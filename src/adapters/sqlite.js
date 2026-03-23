import Database from "better-sqlite3";
import { DatabaseAdapter } from "./base.js";
import { IDENTIFIER_RE } from "../constants.js";
import {
  buildSelectQuery,
  buildInsertQuery,
  buildUpdateQuery,
  buildDeleteQuery,
  assertIdentifier
} from "../sql-utils.js";

export class SQLiteAdapter extends DatabaseAdapter {
  #db = null;

  constructor(config) {
    super(config);
    // Warn if SSH config is provided for SQLite
    if (config.ssh?.enabled) {
      console.warn("SSH tunnel configuration is ignored in SQLite mode");
    }
  }

  get type() {
    return "sqlite";
  }

  quoteIdentifier(name) {
    assertIdentifier(name, "identifier");
    return `"${name}"`;
  }

  async #getDb() {
    if (!this.#db) {
      this.#db = new Database(this.config.dbPath);
    }
    return this.#db;
  }

  async connect() {
    const db = await this.#getDb();
    const versionRow = db.prepare("SELECT sqlite_version() AS version").get();
    const version = versionRow?.version ?? "unknown";

    return {
      connected: true,
      database: this.config.dbPath,
      version,
      sshTunnel: { enabled: false }
    };
  }

  async getSchema(table) {
    const db = await this.#getDb();
    let tables = [];

    if (table) {
      tables = [table];
    } else if (this.config.allowedTables.has("*")) {
      const rows = db.prepare(`
        SELECT name AS tableName
        FROM sqlite_master
        WHERE type = 'table'
        ORDER BY name
      `).all();
      tables = rows.map((row) => row.tableName);
    } else {
      tables = Array.from(this.config.allowedTables);
    }

    if (!tables.length) {
      return { database: this.config.dbPath, tables: {} };
    }

    const schema = {};
    for (const tableName of tables) {
      const columns = db.pragma(`table_info(${JSON.stringify(tableName)})`);
      schema[tableName] = columns.map((col) => ({
        name: col.name,
        type: col.type,
        nullable: col.notnull === 0,
        default: col.dflt_value,
        key: col.pk > 0 ? "PRI" : null,
        extra: null
      }));
    }

    return {
      database: this.config.dbPath,
      tableCount: Object.keys(schema).length,
      tables: schema
    };
  }

  /**
   * Execute raw SQL with parameterized values
   * @param {string} sql - SQL query
   * @param {Array} values - Parameter values
   * @returns {Promise<{rows: Array, rowCount: number, affectedRows?: number, insertId?: number}>}
   */
  async executeSql(sql, values = []) {
    const db = await this.#getDb();

    // Detect if it's a SELECT query
    const isSelect = sql.trim().toUpperCase().startsWith("SELECT");

    if (isSelect) {
      const stmt = db.prepare(sql);
      const rows = stmt.all(...values);
      return { rows, rowCount: rows.length };
    }

    // INSERT/UPDATE/DELETE
    const stmt = db.prepare(sql);
    const result = stmt.run(...values);

    return {
      rows: [],
      rowCount: 0,
      affectedRows: result.changes,
      insertId: result.lastInsertRowid ?? null
    };
  }

  /**
   * Enhanced query with support for JOINs, GROUP BY, etc.
   * @param {Object|string} params - Query parameters or table name (legacy)
   */
  async query(params) {
    // Support legacy signature for backward compatibility
    if (typeof params === "string") {
      const table = params;
      const columns = arguments[1];
      const where = arguments[2];
      const orderBy = arguments[3];
      const limit = arguments[4];

      return this.#legacyQuery(table, columns, where, orderBy, limit);
    }

    const { sql, values } = buildSelectQuery({
      ...params,
      config: this.config
    });

    // Convert MySQL backticks to SQLite double quotes
    const sqliteSql = sql.replace(/`/g, '"');

    const db = await this.#getDb();
    const stmt = db.prepare(sqliteSql);
    const rows = stmt.all(...values);

    return { rows, rowCount: rows.length };
  }

  async #legacyQuery(table, columns, where, orderBy, limit) {
    const db = await this.#getDb();
    assertIdentifier(table, "table");

    const selected = this.#parseColumns(columns ?? ["*"]);
    const { sql: whereSql, values } = this.#buildWhere(where);
    const orderBySql = this.#buildOrderBy(orderBy);

    const safeLimit = Number.isFinite(limit) ? Math.max(1, limit) : this.config.defaultLimit;

    const sql = `SELECT ${selected} FROM ${this.quoteIdentifier(table)}${whereSql}${orderBySql} LIMIT ?`;
    const stmt = db.prepare(sql);
    const rows = stmt.all(...values, safeLimit);

    return { rows, rowCount: rows.length };
  }

  #buildWhere(where) {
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
      clauses.push(`${this.quoteIdentifier(key)} = ?`);
      values.push(where[key]);
    }
    return { sql: ` WHERE ${clauses.join(" AND ")}`, values };
  }

  #buildOrderBy(orderBy) {
    if (!orderBy) return "";
    if (typeof orderBy !== "object" || Array.isArray(orderBy)) {
      throw new Error("orderBy must be an object like { column: 'id', direction: 'DESC' }");
    }
    const column = orderBy.column;
    const direction = String(orderBy.direction ?? "ASC").toUpperCase();
    if (!column) throw new Error("orderBy.column is required");
    assertIdentifier(column, "orderBy.column");
    if (direction !== "ASC" && direction !== "DESC") {
      throw new Error("orderBy.direction must be ASC or DESC");
    }
    return ` ORDER BY ${this.quoteIdentifier(column)} ${direction}`;
  }

  #parseColumns(columns) {
    if (!columns || !columns.length) return "*";
    if (!Array.isArray(columns)) {
      throw new Error("columns must be an array");
    }
    if (columns.length === 1 && columns[0] === "*") return "*";
    return columns
      .map((col) => {
        assertIdentifier(col, "column");
        return this.quoteIdentifier(col);
      })
      .join(", ");
  }

  /**
   * Insert row(s) into table
   * @param {string} table - Table name
   * @param {Object|Array} data - Row data or array of rows
   */
  async insert(table, data) {
    const db = await this.#getDb();
    assertIdentifier(table, "table");

    // Use the new buildInsertQuery for batch support
    const { sql, values } = buildInsertQuery(table, data);

    // Convert MySQL backticks to SQLite double quotes
    const sqliteSql = sql.replace(/`/g, '"');

    const stmt = db.prepare(sqliteSql);
    const result = stmt.run(...values);

    return {
      affectedRows: result.changes,
      insertId: result.lastInsertRowid ?? null
    };
  }

  /**
   * Update rows in table
   * @param {Object} params - Update parameters
   */
  async update(params) {
    const { sql, values } = buildUpdateQuery({
      ...params,
      config: this.config
    });

    // Convert MySQL backticks to SQLite double quotes
    const sqliteSql = sql.replace(/`/g, '"');

    const db = await this.#getDb();
    const stmt = db.prepare(sqliteSql);
    const result = stmt.run(...values);

    return { affectedRows: result.changes };
  }

  /**
   * Delete rows from table
   * @param {Object|string} params - Delete parameters or table name (legacy)
   */
  async delete(params) {
    // Support legacy signature
    if (typeof params === "string") {
      const table = params;
      const where = arguments[1];
      return this.#legacyDelete(table, where);
    }

    if (!params.where && !this.config.allowEmptyDelete) {
      throw new Error("where is required for delete (set ALLOW_EMPTY_DELETE=true to override)");
    }

    const { sql, values } = buildDeleteQuery({
      ...params,
      config: this.config
    });

    // Convert MySQL backticks to SQLite double quotes
    const sqliteSql = sql.replace(/`/g, '"');

    const db = await this.#getDb();
    const stmt = db.prepare(sqliteSql);
    const result = stmt.run(...values);

    return { affectedRows: result.changes };
  }

  async #legacyDelete(table, where) {
    const db = await this.#getDb();
    assertIdentifier(table, "table");

    const { sql: whereSql, values } = this.#buildWhere(where);

    if (!whereSql && !this.config.allowEmptyDelete) {
      throw new Error("where is required for delete (set ALLOW_EMPTY_DELETE=true to override)");
    }

    const sql = `DELETE FROM ${this.quoteIdentifier(table)}${whereSql}`;
    const stmt = db.prepare(sql);
    const result = stmt.run(...values);

    return { affectedRows: result.changes };
  }

  async close() {
    if (this.#db) {
      this.#db.close();
      this.#db = null;
    }
  }
}
