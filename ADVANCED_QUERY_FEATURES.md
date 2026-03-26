# Advanced Query Features

This document describes the new advanced query features added to the SQL-mcp-server.

## New Tools
### `db_update`
Update rows in a table.

**Basic usage:**
```json
{
  "table": "users",
  "set": { "status": "inactive" },
  "where": { "id": 1 }
}
```
**With expressions:**
```json
{
  "table": "users",
  "set": {
    "status": "inactive",
    "updated_at": { "expr": "NOW()" }
  },
  "where": { "id": 1 }
}
```
**Allowed expressions:** `NOW()`, `CURRENT_DATE()`, `CURRENT_TIMESTAMP()`, `CURRENT_TIME()`, `NULL`

## Enhanced WHERE Operators
All query tools now support advanced WHERE conditions:

| Operator | Description | Example |
|----------|-------------|---------|
| `eq` | Equal | `{ "age": { "eq": 18 } }` |
| `ne` | Not equal | `{ "status": { "ne": "deleted" } }` |
| `gt` | Greater than | `{ "age": { "gt": 18 } }` |
| `gte` | Greater than or equal | `{ "age": { "gte": 18 } }` |
| `lt` | Less than | `{ "age": { "lt": 65 } }` |
| `lte` | Less than or equal | `{ "age": { "lte": 65 } }` |
| `like` | Pattern match (%) | `{ "name": { "like": "%John%" } }` |
| `in` | Value in list | `{ "status": { "in": ["active", "pending"] } }` |
| `between` | Range | `{ "age": { "between": [18, 65] } }` |
| `isnull` | Is NULL | `{ "deleted_at": { "isnull": true } }` |
| `isnotnull` | Is NOT NULL | `{ "email": { "isnotnull": true } }` |

## Subquery Support

### IN / NOT IN Subquery
```json
{
  "table": "users",
  "where": {
    "id": {
      "subquery": {
        "table": "orders",
        "columns": ["user_id"],
        "where": { "status": "completed" }
      }
    }
  }
}
```

**NOT IN:**
```json
{
  "table": "users",
  "where": {
    "id": {
      "not": true,
      "subquery": {
        "table": "banned_users",
        "columns": ["user_id"]
      }
    }
  }
}
```

### Scalar Subquery with Comparison Operators
Use subqueries that return a single value with comparison operators:

**Greater than average:**
```json
{
  "table": "employees",
  "where": {
    "salary": {
      "gte": {
        "subquery": {
          "table": "employees",
          "aggregates": [{ "func": "AVG", "column": "salary" }]
        }
      }
    }
  }
}
```

**Less than max:**
```json
{
  "table": "products",
  "where": {
    "price": {
      "lt": {
        "subquery": {
          "table": "products",
          "aggregates": [{ "func": "MAX", "column": "price" }]
        }
      }
    }
  }
}
```

**Supported comparison operators with subquery:** `eq`, `ne`, `gt`, `gte`, `lt`, `lte`

**Limitations:** Maximum subquery depth is 1.

## JOIN Support
Query across multiple tables with JOIN.

```json
{
  "table": "users",
  "columns": ["users.id", "users.name", "orders.total"],
  "joins": [
    {
      "table": "orders",
      "type": "LEFT",
      "on": [{ "left": "users.id", "right": "orders.user_id" }]
    }
  ],
  "limit": 10
}
```
**Limitations:** Maximum 1 JOIN per query.

## GROUP BY and Aggregation
Group results with aggregate functions.
```json
{
  "table": "orders",
  "columns": ["status"],
  "aggregates": [
    { "func": "COUNT", "column": "*", "as": "total" },
    { "func": "SUM", "column": "amount", "as": "total_amount" }
  ],
  "groupBy": ["status"],
  "having": { "total": { "gt": 10 } }
}
```
**Supported aggregates:** `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`

## Batch Insert
Insert multiple rows at once.
```json
{
  "table": "users",
  "data": [
    { "name": "Tom", "age": 18 },
    { "name": "Jerry", "age": 20 }
  ]
}
```
**Note:** All rows must have the same columns.
