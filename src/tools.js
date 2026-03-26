export function toolDefinitions(config) {
  const tools = [];

  if (config.allowedMethods.has("connect")) {
    tools.push({
      name: "db_connect",
      description: "Connect to database and verify credentials/database access.",
      inputSchema: {
        type: "object",
        properties: {}
      }
    });
  }

  if (config.allowedMethods.has("schema")) {
    tools.push({
      name: "db_describe_schema",
      description: "Show table schema in current database (allowed tables only).",
      inputSchema: {
        type: "object",
        properties: {
          table: {
            type: "string",
            description: "Optional table name (must be allowed). If omitted, returns all allowed tables."
          }
        }
      }
    });
  }

  if (config.allowedMethods.has("query")) {
    tools.push({
      name: "db_query",
      description: `Query rows from an allowed table with advanced features.

COMPLETE EXAMPLES:

1. Basic query:
{"table": "users", "limit": 10}

2. Select specific columns:
{"table": "users", "columns": ["id", "name", "email"], "limit": 10}

3. WHERE with simple equality:
{"table": "users", "where": {"id": 1}}

4. WHERE with operators (use these for filtering):
{"table": "users", "where": {"age": {"gte": 18}, "status": {"in": ["active", "pending"]}}}

Available WHERE operators:
- {"field": {"eq": value}} - equals
- {"field": {"ne": value}} - not equals
- {"field": {"gt": value}} - greater than
- {"field": {"gte": value}} - greater than or equal
- {"field": {"lt": value}} - less than
- {"field": {"lte": value}} - less than or equal
- {"field": {"like": "%pattern%"}} - pattern match
- {"field": {"in": [value1, value2]}} - in list
- {"field": {"not-in": [value1, value2]}} - not in list
- {"field": {"between": [min, max]}} - range
- {"field": {"isnull": true}} - is null
- {"field": {"isnotnull": true}} - is not null

5. WHERE with IN subquery:
{"table": "users", "where": {"id": {"subquery": {"table": "orders", "columns": ["user_id"], "where": {"status": "completed"}}}}}

6. WHERE with NOT IN subquery:
{"table": "users", "where": {"id": {"not": true, "subquery": {"table": "banned_users", "columns": ["user_id"]}}}}

7. WHERE with scalar subquery (comparison operator + subquery):
{"table": "employees", "where": {"salary": {"gte": {"subquery": {"table": "employees", "aggregates": [{"func": "AVG", "column": "salary"}]}}}}}

8. JOIN query (max 1 JOIN):
{"table": "users", "columns": ["users.id", "users.name", "orders.total"], "joins": [{"table": "orders", "type": "LEFT", "on": [{"left": "users.id", "right": "orders.user_id"}]}], "where": {"orders.status": "paid"}}

JOIN structure:
- table: table to join (required)
- type: "INNER", "LEFT", or "RIGHT" (default: "INNER")
- alias: optional alias for joined table
- on: array of conditions, each with "left" and "right" columns (required)

9. GROUP BY with aggregates:
{"table": "orders", "groupBy": ["status"], "aggregates": [{"func": "COUNT", "column": "*", "as": "total"}, {"func": "SUM", "column": "amount", "as": "total_amount"}]}

Aggregate functions: COUNT, SUM, AVG, MIN, MAX

10. GROUP BY with HAVING:
{"table": "orders", "groupBy": ["user_id"], "aggregates": [{"func": "SUM", "column": "amount", "as": "total"}], "having": {"total": {"gt": 1000}}}

11. ORDER BY (single column):
{"table": "users", "orderBy": {"column": "created_at", "direction": "DESC"}}

12. ORDER BY (multiple columns - requires enhanced mode with WHERE operators/JOIN/GROUP BY):
{"table": "users", "where": {"age": {"gt": 0}}, "orderBy": [{"column": "status"}, {"column": "created_at", "direction": "DESC"}]}

IMPORTANT: To use array orderBy, you MUST include WHERE operators, JOIN, or GROUP BY in the same query.`,
      inputSchema: {
        type: "object",
        properties: {
          table: { type: "string", description: "Target table name (must be allowed)." },
          columns: {
            type: "array",
            items: { type: "string" },
            description: "Columns to select, default ['*']."
          },
          aggregates: {
            type: "array",
            items: {
              type: "object",
              properties: {
                func: { type: "string", enum: ["COUNT", "SUM", "AVG", "MIN", "MAX"] },
                column: { type: "string", description: "Column name or * for COUNT" },
                as: { type: "string", description: "Alias for result" }
              },
              required: ["func"]
            },
            description: "Aggregate functions. Example: [{\"func\": \"COUNT\", \"column\": \"*\", \"as\": \"total\"}]"
          },
          joins: {
            type: "array",
            items: {
              type: "object",
              properties: {
                table: { type: "string", description: "Table to join" },
                alias: { type: "string", description: "Optional alias for joined table" },
                type: { type: "string", enum: ["INNER", "LEFT", "RIGHT"], default: "INNER" },
                on: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      left: { type: "string", description: "Left column (e.g., 'users.id')" },
                      right: { type: "string", description: "Right column (e.g., 'orders.user_id')" }
                    },
                    required: ["left", "right"]
                  },
                  description: "ON conditions. Example: [{\"left\": \"users.id\", \"right\": \"orders.user_id\"}]"
                }
              },
              required: ["table", "on"]
            },
            description: "JOIN specifications (max 1). Example: [{\"table\": \"orders\", \"type\": \"LEFT\", \"on\": [{\"left\": \"users.id\", \"right\": \"orders.user_id\"}]}]"
          },
          where: {
            type: "object",
            description: `WHERE conditions. Supports operators and subqueries.

Simple equality: {"id": 1}
Operators: {"age": {"gte": 18}, "status": {"in": ["active", "pending"]}}
IN subquery: {"id": {"subquery": {"table": "orders", "columns": ["user_id"], "where": {"status": "completed"}}}}
Scalar subquery: {"salary": {"gte": {"subquery": {"table": "employees", "aggregates": [{"func": "AVG", "column": "salary"}]}}}}`
          },
          groupBy: {
            type: "array",
            items: { type: "string" },
            description: "GROUP BY columns. Example: [\"status\", \"category\"]"
          },
          having: {
            type: "object",
            description: "HAVING conditions (used with GROUP BY). Same operator support as WHERE."
          },
          orderBy: {
            oneOf: [
              {
                type: "object",
                properties: {
                  column: { type: "string" },
                  direction: { type: "string", enum: ["ASC", "DESC"] }
                },
                required: ["column"]
              },
              {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    column: { type: "string" },
                    direction: { type: "string", enum: ["ASC", "DESC"] }
                  },
                  required: ["column"]
                }
              }
            ],
            description: "ORDER BY. Single object always works. Array format requires enhanced mode (include WHERE operators, JOIN, or GROUP BY)."
          },
          limit: { type: "number", minimum: 1 }
        },
        required: ["table"]
      }
    });
  }

  if (config.allowedMethods.has("insert")) {
    tools.push({
      name: "db_insert",
      description: `Insert row(s) into an allowed table.

SINGLE ROW:
{"table": "users", "data": {"name": "Tom", "age": 25}}

BATCH INSERT (multiple rows - all must have same columns):
{"table": "users", "data": [{"name": "Tom", "age": 25}, {"name": "Jerry", "age": 30}]}`,
      inputSchema: {
        type: "object",
        properties: {
          table: { type: "string", description: "Target table name (must be allowed)." },
          data: {
            oneOf: [
              { type: "object" },
              { type: "array", items: { type: "object" } }
            ],
            description: "Row object or array of row objects. All rows must have the same columns."
          }
        },
        required: ["table", "data"]
      }
    });
  }

  if (config.allowedMethods.has("update")) {
    tools.push({
      name: "db_update",
      description: `Update rows in an allowed table.

BASIC UPDATE:
{"table": "users", "set": {"status": "inactive"}, "where": {"id": 1}}

UPDATE MULTIPLE FIELDS:
{"table": "users", "set": {"status": "inactive", "name": "Updated"}, "where": {"id": 1}}

WITH SQL EXPRESSION (allowed: NOW(), CURRENT_DATE(), CURRENT_TIMESTAMP(), CURRENT_TIME(), NULL):
{"table": "users", "set": {"status": "inactive", "updated_at": {"expr": "NOW()"}}, "where": {"id": 1}}

WITH WHERE OPERATORS:
{"table": "users", "set": {"status": "banned"}, "where": {"last_login": {"lt": "2024-01-01"}, "status": {"in": ["active", "pending"]}}}

WITH LIMIT:
{"table": "logs", "set": {"processed": true}, "where": {"processed": false}, "orderBy": {"column": "created_at", "direction": "ASC"}, "limit": 100}`,
      inputSchema: {
        type: "object",
        properties: {
          table: { type: "string", description: "Target table name (must be allowed)." },
          set: {
            type: "object",
            description: `Fields to update. Simple values: {"name": "Tom"}. SQL expressions: {"updated_at": {"expr": "NOW()"}}`
          },
          where: {
            type: "object",
            description: "WHERE conditions. Supports all operators: eq, ne, gt, gte, lt, lte, like, in, not-in, between, isnull, isnotnull."
          },
          orderBy: {
            type: "object",
            properties: {
              column: { type: "string" },
              direction: { type: "string", enum: ["ASC", "DESC"] }
            },
            required: ["column"]
          },
          limit: { type: "number", minimum: 1 }
        },
        required: ["table", "set"]
      }
    });
  }

  if (config.allowedMethods.has("delete")) {
    tools.push({
      name: "db_delete",
      description: `Delete rows from an allowed table. ALWAYS specify WHERE to avoid deleting all rows!

BASIC DELETE:
{"table": "users", "where": {"id": 1}}

WITH WHERE OPERATORS:
{"table": "logs", "where": {"created_at": {"lt": "2023-01-01"}}}

WITH IN OPERATOR:
{"table": "temp_data", "where": {"id": {"in": [1, 2, 3, 4, 5]}}}

WITH LIMIT:
{"table": "logs", "where": {"level": "debug"}, "orderBy": {"column": "created_at", "direction": "ASC"}, "limit": 1000}

WARNING: Without WHERE, ALL rows will be deleted!`,
      inputSchema: {
        type: "object",
        properties: {
          table: { type: "string", description: "Target table name (must be allowed)." },
          where: {
            type: "object",
            description: "WHERE conditions. Supports all operators: eq, ne, gt, gte, lt, lte, like, in, not-in, between, isnull, isnotnull."
          },
          orderBy: {
            type: "object",
            properties: {
              column: { type: "string" },
              direction: { type: "string", enum: ["ASC", "DESC"] }
            },
            required: ["column"]
          },
          limit: { type: "number", minimum: 1 }
        },
        required: ["table"]
      }
    });
  }

  return tools;
}
