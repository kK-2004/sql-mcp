import { describe, it } from "node:test";
import assert from "node:assert";
import {
  buildWhere,
  buildJoin,
  buildGroupBy,
  buildHaving,
  buildSet,
  buildOrderBy,
  parseColumns,
  buildSelectQuery,
  buildUpdateQuery,
  buildInsertQuery,
  buildDeleteQuery,
  validateExpression,
  quoteIdentifier
} from "../src/sql-utils.js";

const mockConfig = {
  allowedTables: new Set(["users", "orders", "products"]),
  allowedMethods: new Set(["query", "insert", "update", "delete"])
};

describe("quoteIdentifier", () => {
  it("should quote simple identifiers", () => {
    assert.strictEqual(quoteIdentifier("id"), "`id`");
  });

  it("should quote table.column format", () => {
    assert.strictEqual(quoteIdentifier("users.id"), "`users`.`id`");
  });

  it("should throw on invalid identifiers", () => {
    assert.throws(() => quoteIdentifier("123invalid"));
    assert.throws(() => quoteIdentifier("invalid-name"));
  });
});

describe("buildWhere", () => {
  it("should handle null/undefined", () => {
    assert.deepStrictEqual(buildWhere(null), { sql: "", values: [] });
    assert.deepStrictEqual(buildWhere(undefined), { sql: "", values: [] });
  });

  it("should handle empty object", () => {
    assert.deepStrictEqual(buildWhere({}), { sql: "", values: [] });
  });

  it("should build simple equality conditions", () => {
    const result = buildWhere({ id: 1 });
    assert.strictEqual(result.sql, " WHERE `id` = ?");
    assert.deepStrictEqual(result.values, [1]);
  });

  it("should build multiple conditions with AND", () => {
    const result = buildWhere({ id: 1, status: "active" });
    assert.ok(result.sql.includes("AND"));
    assert.strictEqual(result.values.length, 2);
  });

  it("should handle gt operator", () => {
    const result = buildWhere({ age: { gt: 18 } });
    assert.strictEqual(result.sql, " WHERE `age` > ?");
    assert.deepStrictEqual(result.values, [18]);
  });

  it("should handle gte operator", () => {
    const result = buildWhere({ age: { gte: 18 } });
    assert.strictEqual(result.sql, " WHERE `age` >= ?");
    assert.deepStrictEqual(result.values, [18]);
  });

  it("should handle lt operator", () => {
    const result = buildWhere({ age: { lt: 65 } });
    assert.strictEqual(result.sql, " WHERE `age` < ?");
    assert.deepStrictEqual(result.values, [65]);
  });

  it("should handle lte operator", () => {
    const result = buildWhere({ age: { lte: 65 } });
    assert.strictEqual(result.sql, " WHERE `age` <= ?");
    assert.deepStrictEqual(result.values, [65]);
  });

  it("should handle ne operator", () => {
    const result = buildWhere({ status: { ne: "deleted" } });
    assert.strictEqual(result.sql, " WHERE `status` != ?");
    assert.deepStrictEqual(result.values, ["deleted"]);
  });

  it("should handle like operator", () => {
    const result = buildWhere({ name: { like: "%John%" } });
    assert.strictEqual(result.sql, " WHERE `name` LIKE ?");
    assert.deepStrictEqual(result.values, ["%John%"]);
  });

  it("should handle in operator", () => {
    const result = buildWhere({ status: { in: ["active", "pending"] } });
    assert.strictEqual(result.sql, " WHERE `status` IN (?, ?)");
    assert.deepStrictEqual(result.values, ["active", "pending"]);
  });

  it("should handle between operator", () => {
    const result = buildWhere({ age: { between: [18, 65] } });
    assert.strictEqual(result.sql, " WHERE `age` BETWEEN ? AND ?");
    assert.deepStrictEqual(result.values, [18, 65]);
  });

  it("should handle isnull operator", () => {
    const result = buildWhere({ deleted_at: { isnull: true } });
    assert.strictEqual(result.sql, " WHERE `deleted_at` IS NULL");
    assert.deepStrictEqual(result.values, []);
  });

  it("should handle isnotnull operator", () => {
    const result = buildWhere({ email: { isnotnull: true } });
    assert.strictEqual(result.sql, " WHERE `email` IS NOT NULL");
    assert.deepStrictEqual(result.values, []);
  });

  it("should handle null values as IS NULL", () => {
    const result = buildWhere({ deleted_at: null });
    assert.strictEqual(result.sql, " WHERE `deleted_at` IS NULL");
  });

  it("should handle array as IN clause", () => {
    const result = buildWhere({ id: [1, 2, 3] });
    assert.strictEqual(result.sql, " WHERE `id` IN (?, ?, ?)");
    assert.deepStrictEqual(result.values, [1, 2, 3]);
  });

  it("should handle IN subquery", () => {
    const result = buildWhere({
      id: {
        subquery: {
          table: "orders",
          columns: ["user_id"],
          where: { status: "completed" }
        }
      }
    });
    assert.ok(result.sql.includes("`id` IN (SELECT `user_id` FROM `orders`"));
    assert.ok(result.sql.includes("`status` = ?"));
    assert.deepStrictEqual(result.values, ["completed"]);
  });

  it("should handle NOT IN subquery", () => {
    const result = buildWhere({
      id: {
        not: true,
        subquery: {
          table: "banned_users",
          columns: ["user_id"]
        }
      }
    });
    assert.ok(result.sql.includes("`id` NOT IN (SELECT `user_id` FROM `banned_users`)"));
    assert.deepStrictEqual(result.values, []);
  });

  it("should handle comparison operator with subquery (gte)", () => {
    const result = buildWhere({
      age: {
        gte: {
          subquery: {
            table: "users",
            columns: [],
            aggregates: [{ func: "AVG", column: "age" }]
          }
        }
      }
    }, 0, mockConfig);
    assert.ok(result.sql.includes("`age` >= (SELECT AVG(`age`) FROM `users`)"));
    assert.deepStrictEqual(result.values, []);
  });

  it("should handle comparison operator with subquery (gt)", () => {
    const result = buildWhere({
      price: {
        gt: {
          subquery: {
            table: "products",
            columns: ["price"],
            where: { category: "premium" }
          }
        }
      }
    }, 0, mockConfig);
    assert.ok(result.sql.includes("`price` > (SELECT `price` FROM `products`"));
    assert.deepStrictEqual(result.values, ["premium"]);
  });

  it("should handle comparison operator with subquery (lt)", () => {
    const result = buildWhere({
      price: {
        lt: {
          subquery: {
            table: "products",
            columns: [],
            aggregates: [{ func: "MAX", column: "price" }]
          }
        }
      }
    }, 0, mockConfig);
    assert.ok(result.sql.includes("`price` < (SELECT MAX(`price`) FROM `products`)"));
  });

  it("should handle eq operator with subquery", () => {
    const result = buildWhere({
      total: {
        eq: {
          subquery: {
            table: "orders",
            columns: [],
            aggregates: [{ func: "MAX", column: "amount" }]
          }
        }
      }
    }, 0, mockConfig);
    assert.ok(result.sql.includes("`total` = (SELECT MAX(`amount`) FROM `orders`)"));
  });
});

describe("buildJoin", () => {
  it("should handle null/undefined", () => {
    assert.strictEqual(buildJoin(null, "users", mockConfig), "");
    assert.strictEqual(buildJoin(undefined, "users", mockConfig), "");
  });

  it("should handle empty array", () => {
    assert.strictEqual(buildJoin([], "users", mockConfig), "");
  });

  it("should build INNER JOIN by default", () => {
    const joins = [{ table: "orders", on: [{ left: "users.id", right: "orders.user_id" }] }];
    const result = buildJoin(joins, "users", mockConfig);
    assert.ok(result.includes("INNER JOIN"));
    assert.ok(result.includes("`orders`"));
    assert.ok(result.includes("`users`.`id` = `orders`.`user_id`"));
  });

  it("should build LEFT JOIN", () => {
    const joins = [{ table: "orders", type: "LEFT", on: [{ left: "users.id", right: "orders.user_id" }] }];
    const result = buildJoin(joins, "users", mockConfig);
    assert.ok(result.includes("LEFT JOIN"));
  });

  it("should build RIGHT JOIN", () => {
    const joins = [{ table: "orders", type: "RIGHT", on: [{ left: "users.id", right: "orders.user_id" }] }];
    const result = buildJoin(joins, "users", mockConfig);
    assert.ok(result.includes("RIGHT JOIN"));
  });

  it("should support table alias", () => {
    const joins = [{ table: "orders", alias: "o", type: "LEFT", on: [{ left: "users.id", right: "o.user_id" }] }];
    const result = buildJoin(joins, "users", mockConfig);
    assert.ok(result.includes("AS `o`"));
  });

  it("should throw on more than 1 join", () => {
    const joins = [
      { table: "orders", on: [{ left: "users.id", right: "orders.user_id" }] },
      { table: "products", on: [{ left: "orders.product_id", right: "products.id" }] }
    ];
    assert.throws(() => buildJoin(joins, "users", mockConfig), /Only 1 JOIN/);
  });
});

describe("buildGroupBy", () => {
  it("should handle null/undefined", () => {
    assert.strictEqual(buildGroupBy(null), "");
    assert.strictEqual(buildGroupBy(undefined), "");
  });

  it("should handle empty array", () => {
    assert.strictEqual(buildGroupBy([]), "");
  });

  it("should build GROUP BY clause", () => {
    const result = buildGroupBy(["status"]);
    assert.strictEqual(result, " GROUP BY `status`");
  });

  it("should handle multiple columns", () => {
    const result = buildGroupBy(["status", "category"]);
    assert.strictEqual(result, " GROUP BY `status`, `category`");
  });
});

describe("buildHaving", () => {
  it("should handle null/undefined", () => {
    assert.deepStrictEqual(buildHaving(null), { sql: "", values: [] });
  });

  it("should build HAVING clause", () => {
    const result = buildHaving({ total: { gt: 10 } });
    assert.strictEqual(result.sql, " HAVING `total` > ?");
    assert.deepStrictEqual(result.values, [10]);
  });
});

describe("buildSet", () => {
  it("should build SET clause with simple values", () => {
    const result = buildSet({ name: "Tom", age: 18 });
    assert.ok(result.sql.includes("`name` = ?"));
    assert.ok(result.sql.includes("`age` = ?"));
    assert.deepStrictEqual(result.values, ["Tom", 18]);
  });

  it("should handle expression values", () => {
    const result = buildSet({ updated_at: { expr: "NOW()" } });
    assert.strictEqual(result.sql, "`updated_at` = NOW()");
    assert.deepStrictEqual(result.values, []);
  });

  it("should throw on unsafe expressions", () => {
    assert.throws(() => buildSet({ name: { expr: "DROP TABLE users" } }));
  });
});

describe("validateExpression", () => {
  it("should accept NOW()", () => {
    assert.doesNotThrow(() => validateExpression("NOW()"));
  });

  it("should accept CURRENT_DATE()", () => {
    assert.doesNotThrow(() => validateExpression("CURRENT_DATE()"));
  });

  it("should accept CURRENT_TIMESTAMP()", () => {
    assert.doesNotThrow(() => validateExpression("CURRENT_TIMESTAMP()"));
  });

  it("should accept NULL", () => {
    assert.doesNotThrow(() => validateExpression("NULL"));
  });

  it("should reject unsafe expressions", () => {
    assert.throws(() => validateExpression("DROP TABLE users"));
    assert.throws(() => validateExpression("1; DROP TABLE users"));
  });
});

describe("buildOrderBy", () => {
  it("should handle null/undefined", () => {
    assert.strictEqual(buildOrderBy(null), "");
    assert.strictEqual(buildOrderBy(undefined), "");
  });

  it("should build ORDER BY with ASC by default", () => {
    const result = buildOrderBy({ column: "id" });
    assert.strictEqual(result, " ORDER BY `id` ASC");
  });

  it("should build ORDER BY DESC", () => {
    const result = buildOrderBy({ column: "id", direction: "DESC" });
    assert.strictEqual(result, " ORDER BY `id` DESC");
  });

  it("should handle array of order specs", () => {
    const result = buildOrderBy([
      { column: "created_at", direction: "DESC" },
      { column: "name", direction: "ASC" }
    ]);
    assert.strictEqual(result, " ORDER BY `created_at` DESC, `name` ASC");
  });
});

describe("parseColumns", () => {
  it("should return * for null/empty", () => {
    assert.strictEqual(parseColumns(null), "*");
    assert.strictEqual(parseColumns([]), "*");
  });

  it("should return * for explicit *", () => {
    assert.strictEqual(parseColumns(["*"]), "*");
  });

  it("should quote column names", () => {
    const result = parseColumns(["id", "name"]);
    assert.strictEqual(result, "`id`, `name`");
  });

  it("should handle aggregates", () => {
    const result = parseColumns(["status"], [{ func: "COUNT", column: "id", as: "total" }]);
    assert.ok(result.includes("`status`"));
    assert.ok(result.includes("COUNT(`id`)"));
    assert.ok(result.includes("AS `total`"));
  });

  it("should handle COUNT(*)", () => {
    const result = parseColumns(null, [{ func: "COUNT", column: "*", as: "total" }]);
    assert.strictEqual(result, "COUNT(*) AS `total`");
  });

  it("should throw on invalid aggregate function", () => {
    assert.throws(() => parseColumns(null, [{ func: "DROP", column: "*" }]));
  });
});

describe("buildSelectQuery", () => {
  it("should build simple SELECT", () => {
    const { sql, values } = buildSelectQuery({ table: "users", config: mockConfig });
    assert.ok(sql.startsWith("SELECT * FROM `users`"));
    assert.deepStrictEqual(values, []);
  });

  it("should build SELECT with WHERE", () => {
    const { sql, values } = buildSelectQuery({
      table: "users",
      where: { id: 1 },
      config: mockConfig
    });
    assert.ok(sql.includes("WHERE `id` = ?"));
    assert.deepStrictEqual(values, [1]);
  });

  it("should build SELECT with JOIN", () => {
    const { sql } = buildSelectQuery({
      table: "users",
      joins: [{ table: "orders", on: [{ left: "users.id", right: "orders.user_id" }] }],
      config: mockConfig
    });
    assert.ok(sql.includes("INNER JOIN"));
  });

  it("should build SELECT with GROUP BY", () => {
    const { sql } = buildSelectQuery({
      table: "orders",
      groupBy: ["status"],
      aggregates: [{ func: "COUNT", column: "*", as: "total" }],
      config: mockConfig
    });
    assert.ok(sql.includes("GROUP BY `status`"));
  });

  it("should build SELECT with ORDER BY", () => {
    const { sql } = buildSelectQuery({
      table: "users",
      orderBy: { column: "created_at", direction: "DESC" },
      config: mockConfig
    });
    assert.ok(sql.includes("ORDER BY `created_at` DESC"));
  });

  it("should build SELECT with LIMIT", () => {
    const { sql } = buildSelectQuery({
      table: "users",
      limit: 10,
      config: mockConfig
    });
    assert.ok(sql.includes("LIMIT 10"));
  });
});

describe("buildUpdateQuery", () => {
  it("should build UPDATE query", () => {
    const { sql, values } = buildUpdateQuery({
      table: "users",
      set: { name: "Tom" },
      where: { id: 1 },
      config: mockConfig
    });
    assert.ok(sql.startsWith("UPDATE `users` SET"));
    assert.ok(sql.includes("`name` = ?"));
    assert.ok(sql.includes("WHERE `id` = ?"));
    assert.deepStrictEqual(values, ["Tom", 1]);
  });

  it("should handle expression in SET", () => {
    const { sql, values } = buildUpdateQuery({
      table: "users",
      set: { updated_at: { expr: "NOW()" } },
      where: { id: 1 },
      config: mockConfig
    });
    assert.ok(sql.includes("`updated_at` = NOW()"));
    assert.deepStrictEqual(values, [1]);
  });
});

describe("buildInsertQuery", () => {
  it("should build single row INSERT", () => {
    const { sql, values } = buildInsertQuery("users", { name: "Tom", age: 18 });
    assert.ok(sql.startsWith("INSERT INTO `users`"));
    assert.ok(sql.includes("VALUES"));
    assert.deepStrictEqual(values, ["Tom", 18]);
  });

  it("should build batch INSERT", () => {
    const { sql, values } = buildInsertQuery("users", [
      { name: "Tom", age: 18 },
      { name: "Jerry", age: 20 }
    ]);
    assert.ok(sql.includes("VALUES (?, ?), (?, ?)"));
    assert.deepStrictEqual(values, ["Tom", 18, "Jerry", 20]);
  });

  it("should throw on mismatched columns in batch", () => {
    assert.throws(() => buildInsertQuery("users", [
      { name: "Tom", age: 18 },
      { name: "Jerry" }
    ]));
  });
});

describe("buildDeleteQuery", () => {
  it("should build DELETE query", () => {
    const { sql, values } = buildDeleteQuery({
      table: "users",
      where: { id: 1 },
      config: mockConfig
    });
    assert.strictEqual(sql, "DELETE FROM `users` WHERE `id` = ?");
    assert.deepStrictEqual(values, [1]);
  });

  it("should build DELETE with advanced WHERE", () => {
    const { sql, values } = buildDeleteQuery({
      table: "users",
      where: { age: { lt: 18 } },
      config: mockConfig
    });
    assert.ok(sql.includes("`age` < ?"));
    assert.deepStrictEqual(values, [18]);
  });
});
