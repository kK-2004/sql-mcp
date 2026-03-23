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

SUPPORTED WHERE OPERATORS:
- Equality: {"id": 1}
- Comparison: {"age": {"gt": 18}}, {"price": {"lte": 100}}
- LIKE: {"name": {"like": "%John%"}}
- IN: {"status": {"in": ["active", "pending"]}}
- BETWEEN: {"age": {"between": [18, 65]}}
- NULL check: {"deleted_at": {"isnull": true}}

JOIN SUPPORT (max 1 JOIN):
- {"table": "users", "joins": [{"table": "orders", "type": "LEFT", "on": [{"left": "users.id", "right": "orders.user_id"}]}]}

AGGREGATION:
- {"table": "orders", "groupBy": ["status"], "aggregates": [{"func": "COUNT", "column": "id", "as": "total"}]}`,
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
            description: "Aggregate functions, e.g. [{\"func\": \"COUNT\", \"column\": \"*\", \"as\": \"total\"}]"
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
                  description: "ON conditions"
                }
              },
              required: ["table", "on"]
            },
            description: "JOIN specifications (max 1)."
          },
          where: {
            type: "object",
            description: `WHERE conditions. Supports operators:
- Simple: {"id": 1}
- Operators: {"age": {"gt": 18}}, {"name": {"like": "%test%"}}
- IN: {"status": {"in": ["a", "b"]}}
- BETWEEN: {"price": {"between": [10, 100]}}`
          },
          groupBy: {
            type: "array",
            items: { type: "string" },
            description: "GROUP BY columns"
          },
          having: {
            type: "object",
            description: "HAVING conditions (used with GROUP BY)"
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
            description: "ORDER BY specification(s)"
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

SUPPORTS BATCH INSERT:
- Single row: {"table": "users", "data": {"name": "Tom"}}
- Multiple rows: {"table": "users", "data": [{"name": "Tom"}, {"name": "Jerry"}]}`,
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

SET CLAUSE:
- Simple values: {"set": {"status": "inactive"}}
- SQL expressions: {"set": {"updated_at": {"expr": "NOW()"}}}
- Allowed expressions: NOW(), CURRENT_DATE(), CURRENT_TIMESTAMP(), CURRENT_TIME(), NULL

WHERE supports all operators (see db_query).`,
      inputSchema: {
        type: "object",
        properties: {
          table: { type: "string", description: "Target table name (must be allowed)." },
          set: {
            type: "object",
            description: `Fields to update. Values can be:
- Simple: {"name": "Tom"}
- Expression: {"updated_at": {"expr": "NOW()"}}`
          },
          where: {
            type: "object",
            description: "WHERE conditions (see db_query for operators)"
          },
          orderBy: {
            type: "object",
            properties: {
              column: { type: "string" },
              direction: { type: "string", enum: ["ASC", "DESC"] }
            }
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
      description: `Delete rows from an allowed table.

WHERE supports all operators (see db_query).
Use with caution - always specify WHERE conditions.`,
      inputSchema: {
        type: "object",
        properties: {
          table: { type: "string", description: "Target table name (must be allowed)." },
          where: {
            type: "object",
            description: "WHERE conditions (see db_query for operators)"
          },
          orderBy: {
            type: "object",
            properties: {
              column: { type: "string" },
              direction: { type: "string", enum: ["ASC", "DESC"] }
            }
          },
          limit: { type: "number", minimum: 1 }
        },
        required: ["table"]
      }
    });
  }

  return tools;
}
