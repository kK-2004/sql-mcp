import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { toErrorResult, toTextResult } from "./results.js";
import { toolDefinitions } from "./tools.js";
import { IDENTIFIER_RE } from "./constants.js";
import {
  assertAllowedTable,
  buildSelectQuery,
  buildInsertQuery,
  buildUpdateQuery,
  buildDeleteQuery
} from "./sql-utils.js";

function assertIdentifier(name, label) {
  if (!IDENTIFIER_RE.test(name)) {
    throw new Error(`${label} '${name}' is invalid`);
  }
}

export function registerToolHandlers({ server, adapter, config }) {
  const tools = toolDefinitions(config);
  const connectionState = {
    connected: false,
    currentDatabase: ""
  };

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const toolName = request.params.name;
    const args = request.params.arguments ?? {};

    try {
      if (toolName === "db_connect") {
        if (!config.allowedMethods.has("connect")) throw new Error("connect is not allowed");
        const result = await adapter.connect();
        connectionState.connected = true;
        connectionState.currentDatabase = result.database;
        return toTextResult({
          ...result,
          configSource: "cli_or_env",
          allowedTables: Array.from(config.allowedTables),
          allowedMethods: Array.from(config.allowedMethods)
        });
      }

      if (toolName === "db_describe_schema") {
        if (!config.allowedMethods.has("schema")) throw new Error("schema is not allowed");
        if (!connectionState.connected) {
          throw new Error("Please call db_connect first");
        }

        const table = args.table;
        if (table) assertAllowedTable(table, config);

        const result = await adapter.getSchema(table);
        return toTextResult(result);
      }

      if (toolName === "db_query") {
        if (!config.allowedMethods.has("query")) throw new Error("query is not allowed");

        const table = args.table;
        assertAllowedTable(table, config);

        const limit = Number(args.limit ?? config.defaultLimit);
        const safeLimit = Number.isFinite(limit)
          ? Math.max(1, Math.min(limit, config.maxLimit))
          : config.defaultLimit;

        // Check if using enhanced features (joins, groupBy, aggregates, etc.)
        const useEnhanced = args.joins?.length > 0 ||
                           args.groupBy?.length > 0 ||
                           args.aggregates?.length > 0 ||
                           args.having ||
                           (args.where && hasOperators(args.where));

        if (useEnhanced) {
          // Use enhanced query builder
          const { sql, values } = buildSelectQuery({
            table,
            columns: args.columns,
            aggregates: args.aggregates,
            where: args.where,
            joins: args.joins,
            groupBy: args.groupBy,
            having: args.having,
            orderBy: args.orderBy,
            limit: safeLimit,
            config
          });

          const result = await adapter.executeSql(sql, values);
          return toTextResult({ rows: result.rows, rowCount: result.rows?.length ?? 0 });
        }

        // Legacy path for simple queries
        const result = await adapter.query(table, args.columns, args.where, args.orderBy, safeLimit);
        return toTextResult({ rows: result.rows, rowCount: result.rows?.length ?? 0 });
      }

      if (toolName === "db_insert") {
        if (!config.allowedMethods.has("insert")) throw new Error("insert is not allowed");

        const table = args.table;
        const data = args.data;
        assertAllowedTable(table, config);

        if (!data) {
          throw new Error("data is required");
        }

        // Check if batch insert (array)
        const isBatch = Array.isArray(data);
        if (isBatch && data.length === 0) {
          throw new Error("data array cannot be empty");
        }
        if (!isBatch && (typeof data !== "object" || data === null)) {
          throw new Error("data must be an object or array of objects");
        }

        const result = await adapter.insert(table, data);
        return toTextResult({
          ...result,
          batch: isBatch,
          rowCount: isBatch ? data.length : 1
        });
      }

      if (toolName === "db_update") {
        if (!config.allowedMethods.has("update")) throw new Error("update is not allowed");

        const table = args.table;
        const set = args.set;
        assertAllowedTable(table, config);

        if (!set || typeof set !== "object" || Array.isArray(set)) {
          throw new Error("set must be an object with fields to update");
        }

        const result = await adapter.update({
          table,
          set,
          where: args.where,
          orderBy: args.orderBy,
          limit: args.limit,
          config
        });

        return toTextResult(result);
      }

      if (toolName === "db_delete") {
        if (!config.allowedMethods.has("delete")) throw new Error("delete is not allowed");

        const table = args.table;
        assertAllowedTable(table, config);

        // Check if using enhanced WHERE operators
        const useEnhanced = args.where && hasOperators(args.where);

        if (useEnhanced) {
          const result = await adapter.delete({
            table,
            where: args.where,
            orderBy: args.orderBy,
            limit: args.limit,
            config
          });
          return toTextResult(result);
        }

        // Legacy path
        const result = await adapter.delete(table, args.where);
        return toTextResult(result);
      }

      throw new Error(`unknown tool: ${toolName}`);
    } catch (error) {
      return toErrorResult(error instanceof Error ? error.message : String(error));
    }
  });
}

/**
 * Check if WHERE conditions use advanced operators
 * @param {Object} where - WHERE conditions
 * @returns {boolean}
 */
function hasOperators(where) {
  if (!where || typeof where !== "object") return false;

  for (const value of Object.values(where)) {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      // Check for operator objects like { "gt": 18 }
      const keys = Object.keys(value);
      for (const key of keys) {
        const opLower = key.toLowerCase();
        if (["eq", "ne", "gt", "gte", "lt", "lte", "like", "not-like", "in", "not-in", "between", "isnull", "isnotnull", "subquery"].includes(opLower)) {
          return true;
        }
      }
    }
  }
  return false;
}
