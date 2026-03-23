export const SUPPORTED_METHODS = new Set(["connect", "schema", "query", "insert", "update", "delete"]);

export const IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const SERVER_META = {
  name: "sql-mcp",
  version: "0.2.0"
};

// WHERE clause operators
export const OPERATORS = {
  eq: "=",
  ne: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  like: "LIKE",
  "not-like": "NOT LIKE",
  in: "IN",
  "not-in": "NOT IN",
  between: "BETWEEN",
  isnull: "IS NULL",
  isnotnull: "IS NOT NULL"
};

// Aggregate functions whitelist
export const AGGREGATE_FUNCTIONS = new Set(["COUNT", "SUM", "AVG", "MIN", "MAX"]);

// Safe expressions for SET clause
export const SAFE_EXPRESSIONS = [
  /^NOW\(\)$/,
  /^CURRENT_DATE\(\)$/,
  /^CURRENT_TIMESTAMP\(\)$/,
  /^CURRENT_TIME\(\)$/,
  /^NULL$/
];

// Subquery settings
export const MAX_SUBQUERY_DEPTH = 1;
