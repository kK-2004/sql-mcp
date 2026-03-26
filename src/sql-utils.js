import { IDENTIFIER_RE, OPERATORS, AGGREGATE_FUNCTIONS, SAFE_EXPRESSIONS, MAX_SUBQUERY_DEPTH } from "./constants.js";

export function assertIdentifier(name, label) {
  if (!IDENTIFIER_RE.test(name)) {
    throw new Error(`${label} '${name}' is invalid`);
  }
}

export function quoteIdentifier(name) {
  // Handle table.column format
  if (name.includes(".")) {
    const parts = name.split(".");
    if (parts.length !== 2) {
      throw new Error(`identifier '${name}' is invalid`);
    }
    return parts.map(p => {
      assertIdentifier(p, "identifier part");
      return `\`${p}\``;
    }).join(".");
  }
  assertIdentifier(name, "identifier");
  return `\`${name}\``;
}

export function assertAllowedTable(table, config) {
  assertIdentifier(table, "table");
  if (config.allowedTables.has("*")) return;
  if (!config.allowedTables.has(table)) {
    throw new Error(`table '${table}' is not in ALLOWED_TABLES`);
  }
}

/**
 * Build WHERE clause with support for advanced operators
 * @param {Object} where - Conditions object
 * @param {number} depth - Current subquery depth
 * @param {Object} config - Configuration for table whitelist
 * @returns {{ sql: string, values: any[] }}
 */
export function buildWhere(where, depth = 0, config = null) {
  if (!where) return { sql: "", values: [] };
  if (typeof where !== "object" || Array.isArray(where)) {
    throw new Error("where must be an object like { id: 1 }");
  }

  const keys = Object.keys(where);
  if (!keys.length) return { sql: "", values: [] };

  const clauses = [];
  const values = [];

  for (const key of keys) {
    assertIdentifier(key, "column");
    const value = where[key];

    // Handle operator objects like { "gt": 18 }
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      const opKeys = Object.keys(value);

      // Check for subquery
      if (opKeys.includes("subquery")) {
        const subqueryResult = buildSubquery(value.subquery, depth, config);
        const op = value.not ? "NOT IN" : "IN";
        clauses.push(`${quoteIdentifier(key)} ${op} ${subqueryResult.sql}`);
        values.push(...subqueryResult.values);
        continue;
      }

      // Handle operators
      for (const opKey of opKeys) {
        const opLower = opKey.toLowerCase();
        const opValue = value[opKey];

        // Skip special keys that are not operators
        if (opLower === "not" || opLower === "subquery") {
          continue;
        }

        if (opLower === "isnull" || opLower === "isnotnull") {
          const sqlOp = OPERATORS[opLower];
          clauses.push(`${quoteIdentifier(key)} ${sqlOp}`);
        } else if (opLower === "between") {
          if (!Array.isArray(opValue) || opValue.length !== 2) {
            throw new Error("between operator requires an array of two values");
          }
          clauses.push(`${quoteIdentifier(key)} BETWEEN ? AND ?`);
          values.push(opValue[0], opValue[1]);
        } else if (opLower === "in" || opLower === "not-in") {
          if (!Array.isArray(opValue) || opValue.length === 0) {
            throw new Error(`${opKey} operator requires a non-empty array`);
          }
          const placeholders = opValue.map(() => "?").join(", ");
          const sqlOp = OPERATORS[opLower];
          clauses.push(`${quoteIdentifier(key)} ${sqlOp} (${placeholders})`);
          values.push(...opValue);
        } else if (OPERATORS[opLower]) {
          const sqlOp = OPERATORS[opLower];

          // Check if the value is a subquery
          if (opValue !== null && typeof opValue === "object" && !Array.isArray(opValue) && "subquery" in opValue) {
            const subqueryResult = buildSubquery(opValue.subquery, depth, config);
            clauses.push(`${quoteIdentifier(key)} ${sqlOp} ${subqueryResult.sql}`);
            values.push(...subqueryResult.values);
          } else {
            clauses.push(`${quoteIdentifier(key)} ${sqlOp} ?`);
            values.push(opValue);
          }
        } else {
          throw new Error(`Unknown operator: ${opKey}`);
        }
      }
    } else if (Array.isArray(value)) {
      // Array value defaults to IN operator
      if (value.length === 0) {
        throw new Error("Array value for WHERE clause cannot be empty");
      }
      const placeholders = value.map(() => "?").join(", ");
      clauses.push(`${quoteIdentifier(key)} IN (${placeholders})`);
      values.push(...value);
    } else {
      // Simple equality (backward compatible)
      if (value === null) {
        clauses.push(`${quoteIdentifier(key)} IS NULL`);
      } else {
        clauses.push(`${quoteIdentifier(key)} = ?`);
        values.push(value);
      }
    }
  }

  return { sql: ` WHERE ${clauses.join(" AND ")}`, values };
}

/**
 * Build JOIN clause
 * @param {Array} joins - Array of join specifications
 * @param {string} baseTable - Base table name
 * @param {Object} config - Configuration for table whitelist
 * @returns {string}
 */
export function buildJoin(joins, baseTable, config) {
  if (!joins || !joins.length) return "";

  if (!Array.isArray(joins)) {
    throw new Error("joins must be an array");
  }

  // Limit to 1 JOIN for safety
  if (joins.length > 1) {
    throw new Error("Only 1 JOIN is supported per query");
  }

  const joinClauses = [];

  for (const join of joins) {
    if (!join.table) {
      throw new Error("join.table is required");
    }

    // Validate join table against whitelist
    if (config) {
      assertAllowedTable(join.table, config);
    }

    const alias = join.alias || join.table;
    assertIdentifier(alias, "join alias");

    const joinType = (join.type || "INNER").toUpperCase();
    if (!["INNER", "LEFT", "RIGHT"].includes(joinType)) {
      throw new Error(`join.type must be INNER, LEFT, or RIGHT, got: ${joinType}`);
    }

    // Build ON conditions
    if (!join.on || !Array.isArray(join.on) || join.on.length === 0) {
      throw new Error("join.on conditions are required");
    }

    const onConditions = join.on.map(condition => {
      const leftCol = condition.left;
      const rightCol = condition.right;

      if (!leftCol || !rightCol) {
        throw new Error("join.on condition must have left and right properties");
      }

      return `${quoteIdentifier(leftCol)} = ${quoteIdentifier(rightCol)}`;
    }).join(" AND ");

    joinClauses.push(
      `${joinType} JOIN ${quoteIdentifier(join.table)} AS ${quoteIdentifier(alias)} ON ${onConditions}`
    );
  }

  return " " + joinClauses.join(" ");
}

/**
 * Build GROUP BY clause
 * @param {Array} groupBy - Array of column names
 * @returns {string}
 */
export function buildGroupBy(groupBy) {
  if (!groupBy || !groupBy.length) return "";

  if (!Array.isArray(groupBy)) {
    throw new Error("groupBy must be an array of column names");
  }

  const columns = groupBy.map(col => {
    assertIdentifier(col, "groupBy column");
    return quoteIdentifier(col);
  });

  return ` GROUP BY ${columns.join(", ")}`;
}

/**
 * Build HAVING clause (reuses buildWhere logic)
 * @param {Object} having - Having conditions
 * @returns {{ sql: string, values: any[] }}
 */
export function buildHaving(having) {
  if (!having) return { sql: "", values: [] };

  const result = buildWhere(having);
  // Replace " WHERE " with " HAVING "
  return {
    sql: result.sql.replace(" WHERE ", " HAVING "),
    values: result.values
  };
}

/**
 * Build SET clause for UPDATE
 * @param {Object} set - Set specifications
 * @returns {{ sql: string, values: any[] }}
 */
export function buildSet(set) {
  if (!set || typeof set !== "object" || Array.isArray(set)) {
    throw new Error("set must be an object");
  }

  const keys = Object.keys(set);
  if (!keys.length) {
    throw new Error("set must have at least one field");
  }

  const clauses = [];
  const values = [];

  for (const key of keys) {
    assertIdentifier(key, "set column");
    const value = set[key];

    // Handle expression objects like { "expr": "NOW()" }
    if (value !== null && typeof value === "object" && !Array.isArray(value) && "expr" in value) {
      validateExpression(value.expr);
      clauses.push(`${quoteIdentifier(key)} = ${value.expr}`);
    } else {
      clauses.push(`${quoteIdentifier(key)} = ?`);
      values.push(value);
    }
  }

  return { sql: clauses.join(", "), values };
}

/**
 * Validate expression for SET clause
 * @param {string} expr - Expression to validate
 */
export function validateExpression(expr) {
  if (typeof expr !== "string") {
    throw new Error("expression must be a string");
  }

  const isSafe = SAFE_EXPRESSIONS.some(regex => regex.test(expr.trim()));
  if (!isSafe) {
    throw new Error(`Unsafe expression: ${expr}. Only safe functions like NOW(), CURRENT_DATE() are allowed.`);
  }
}

/**
 * Build subquery
 * @param {Object} subquery - Subquery specification
 * @param {number} currentDepth - Current subquery depth
 * @param {Object} config - Configuration for table whitelist
 * @returns {{ sql: string, values: any[] }}
 */
export function buildSubquery(subquery, currentDepth, config) {
  if (currentDepth >= MAX_SUBQUERY_DEPTH) {
    throw new Error(`Subquery depth exceeds maximum allowed depth of ${MAX_SUBQUERY_DEPTH}`);
  }

  if (!subquery.table) {
    throw new Error("subquery.table is required");
  }

  // Validate subquery table
  if (config) {
    assertAllowedTable(subquery.table, config);
  }

  const columns = parseColumns(subquery.columns, subquery.aggregates);
  const { sql: whereSql, values } = buildWhere(subquery.where, currentDepth + 1, config);

  let sql = `SELECT ${columns} FROM ${quoteIdentifier(subquery.table)}${whereSql}`;

  if (subquery.limit) {
    sql += ` LIMIT ${parseInt(subquery.limit, 10)}`;
  }

  return { sql: `(${sql})`, values };
}

/**
 * Build ORDER BY clause with support for multiple columns
 * @param {Object|Array} orderBy - Order specification(s)
 * @returns {string}
 */
export function buildOrderBy(orderBy) {
  if (!orderBy) return "";

  // Support array of order specs
  let orderSpecs = Array.isArray(orderBy) ? orderBy : [orderBy];

  if (!orderSpecs.length) return "";

  const clauses = [];

  for (const spec of orderSpecs) {
    if (typeof spec !== "object" || Array.isArray(spec)) {
      throw new Error("orderBy must be an object like { column: 'id', direction: 'DESC' }");
    }

    const column = spec.column;
    if (!column) throw new Error("orderBy.column is required");
    assertIdentifier(column, "orderBy.column");

    const direction = String(spec.direction ?? "ASC").toUpperCase();
    if (direction !== "ASC" && direction !== "DESC") {
      throw new Error("orderBy.direction must be ASC or DESC");
    }

    clauses.push(`${quoteIdentifier(column)} ${direction}`);
  }

  return ` ORDER BY ${clauses.join(", ")}`;
}

/**
 * Parse columns with support for aggregates
 * @param {Array} columns - Column names or specs
 * @param {Array} aggregates - Aggregate specifications
 * @returns {string}
 */
export function parseColumns(columns, aggregates) {
  const parts = [];

  // Parse regular columns
  if (columns && columns.length) {
    if (!Array.isArray(columns)) {
      throw new Error("columns must be an array");
    }
    for (const col of columns) {
      if (col === "*") {
        parts.push("*");
      } else {
        assertIdentifier(col, "column");
        parts.push(quoteIdentifier(col));
      }
    }
  }

  // Parse aggregates
  if (aggregates && aggregates.length) {
    if (!Array.isArray(aggregates)) {
      throw new Error("aggregates must be an array");
    }
    for (const agg of aggregates) {
      if (!agg.func || !AGGREGATE_FUNCTIONS.has(agg.func.toUpperCase())) {
        throw new Error(`Invalid aggregate function: ${agg.func}. Allowed: COUNT, SUM, AVG, MIN, MAX`);
      }

      const func = agg.func.toUpperCase();
      let col = agg.column || "*";

      if (col !== "*") {
        assertIdentifier(col, "aggregate column");
        col = quoteIdentifier(col);
      }

      let expr = `${func}(${col})`;

      if (agg.as) {
        assertIdentifier(agg.as, "aggregate alias");
        expr += ` AS ${quoteIdentifier(agg.as)}`;
      }

      parts.push(expr);
    }
  }

  // Default to * if nothing specified
  if (parts.length === 0) {
    return "*";
  }

  return parts.join(", ");
}

/**
 * Build complete SELECT query
 * @param {Object} params - Query parameters
 * @returns {{ sql: string, values: any[] }}
 */
export function buildSelectQuery(params) {
  const { table, columns, aggregates, where, joins, groupBy, having, orderBy, limit, config } = params;

  const selectClause = parseColumns(columns, aggregates);
  const { sql: whereSql, values } = buildWhere(where, 0, config);
  const joinClause = buildJoin(joins, table, config);
  const groupByClause = buildGroupBy(groupBy);
  const { sql: havingSql, values: havingValues } = buildHaving(having);
  const orderByClause = buildOrderBy(orderBy);

  values.push(...havingValues);

  let sql = `SELECT ${selectClause} FROM ${quoteIdentifier(table)}`;
  sql += joinClause;
  sql += whereSql;
  sql += groupByClause;
  sql += havingSql;
  sql += orderByClause;

  if (limit) {
    sql += ` LIMIT ${parseInt(limit, 10)}`;
  }

  return { sql, values };
}

/**
 * Build UPDATE query
 * @param {Object} params - Update parameters
 * @returns {{ sql: string, values: any[] }}
 */
export function buildUpdateQuery(params) {
  const { table, set, where, orderBy, limit, config } = params;

  const { sql: setSql, values: setValues } = buildSet(set);
  const { sql: whereSql, values: whereValues } = buildWhere(where, 0, config);
  const orderByClause = buildOrderBy(orderBy);

  let sql = `UPDATE ${quoteIdentifier(table)} SET ${setSql}`;
  sql += whereSql;
  sql += orderByClause;

  if (limit) {
    sql += ` LIMIT ${parseInt(limit, 10)}`;
  }

  return { sql, values: [...setValues, ...whereValues] };
}

/**
 * Build INSERT query with batch support
 * @param {string} table - Table name
 * @param {Object|Array} data - Single row object or array of rows
 * @returns {{ sql: string, values: any[] }}
 */
export function buildInsertQuery(table, data) {
  // Normalize to array
  const rows = Array.isArray(data) ? data : [data];

  if (!rows.length) {
    throw new Error("data must be a non-empty object or array");
  }

  // Get columns from first row
  const columns = Object.keys(rows[0]);

  if (!columns.length) {
    throw new Error("data must have at least one field");
  }

  // Validate all columns
  for (const col of columns) {
    assertIdentifier(col, "column");
  }

  // Validate all rows have same columns
  for (let i = 1; i < rows.length; i++) {
    const rowCols = Object.keys(rows[i]);
    if (rowCols.length !== columns.length || !columns.every(c => rowCols.includes(c))) {
      throw new Error("All rows in batch insert must have the same columns");
    }
  }

  const quotedColumns = columns.map(c => quoteIdentifier(c)).join(", ");
  const placeholders = columns.map(() => "?").join(", ");
  const valuesPlaceholder = `(${placeholders})`;

  const allValues = [];
  for (const row of rows) {
    for (const col of columns) {
      allValues.push(row[col]);
    }
  }

  const sql = `INSERT INTO ${quoteIdentifier(table)} (${quotedColumns}) VALUES ${valuesPlaceholder.repeat(rows.length).split(")(").join(rows.length > 1 ? "), (" : "")}`;

  // Fix the SQL generation for multiple rows
  let insertSql;
  if (rows.length === 1) {
    insertSql = `INSERT INTO ${quoteIdentifier(table)} (${quotedColumns}) VALUES (${placeholders})`;
  } else {
    const valuesParts = rows.map(() => `(${placeholders})`).join(", ");
    insertSql = `INSERT INTO ${quoteIdentifier(table)} (${quotedColumns}) VALUES ${valuesParts}`;
  }

  return { sql: insertSql, values: allValues };
}

/**
 * Build DELETE query
 * @param {Object} params - Delete parameters
 * @returns {{ sql: string, values: any[] }}
 */
export function buildDeleteQuery(params) {
  const { table, where, orderBy, limit, config } = params;

  const { sql: whereSql, values } = buildWhere(where, 0, config);
  const orderByClause = buildOrderBy(orderBy);

  let sql = `DELETE FROM ${quoteIdentifier(table)}`;
  sql += whereSql;
  sql += orderByClause;

  if (limit) {
    sql += ` LIMIT ${parseInt(limit, 10)}`;
  }

  return { sql, values };
}
