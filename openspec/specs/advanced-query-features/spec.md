## ADDED Requirements

### Requirement: Enhanced WHERE Operators
The system SHALL support advanced WHERE operators for all query tools.

#### Scenario: Comparison operators
- **WHEN** user specifies WHERE condition with comparison operators
- **THEN** system SHALL support: `eq` (=), `ne` (!=), `gt` (>), `gte` (>=), `lt` (<), `lte` (<=)

#### Scenario: Pattern matching
- **WHEN** user specifies WHERE condition with `like` operator
- **THEN** system SHALL generate SQL LIKE clause with pattern matching

#### Scenario: List membership
- **WHEN** user specifies WHERE condition with `in` or `not-in` operator
- **THEN** system SHALL generate SQL IN / NOT IN clause

#### Scenario: Range query
- **WHEN** user specifies WHERE condition with `between` operator
- **THEN** system SHALL generate SQL BETWEEN clause

#### Scenario: NULL checks
- **WHEN** user specifies WHERE condition with `isnull` or `isnotnull` operator
- **THEN** system SHALL generate SQL IS NULL / IS NOT NULL clause

### Requirement: Subquery Support
The system SHALL support subqueries in WHERE conditions.

#### Scenario: IN subquery
- **WHEN** user specifies WHERE condition with `subquery` object
- **THEN** system SHALL generate SQL IN (SELECT ...) clause

#### Scenario: NOT IN subquery
- **WHEN** user specifies WHERE condition with `not: true` and `subquery` object
- **THEN** system SHALL generate SQL NOT IN (SELECT ...) clause

#### Scenario: Scalar subquery with comparison operators
- **WHEN** user specifies comparison operator (`gt`, `gte`, `lt`, `lte`, `eq`, `ne`) with `subquery` object
- **THEN** system SHALL generate SQL with scalar subquery (e.g., `age >= (SELECT AVG(age) FROM users)`)

#### Scenario: Subquery depth limit
- **WHEN** user attempts nested subqueries beyond depth 1
- **THEN** system SHALL throw an error

### Requirement: JOIN Support
The system SHALL support JOIN operations in SELECT queries.

#### Scenario: JOIN types
- **WHEN** user specifies JOIN with `type` property
- **THEN** system SHALL support `INNER`, `LEFT`, `RIGHT` join types

#### Scenario: JOIN ON conditions
- **WHEN** user specifies JOIN with `on` array
- **THEN** system SHALL generate SQL JOIN ... ON clause with column equality conditions

#### Scenario: JOIN limit
- **WHEN** user specifies more than 1 JOIN
- **THEN** system SHALL throw an error

#### Scenario: Table alias
- **WHEN** user specifies JOIN with `alias` property
- **THEN** system SHALL use the alias in generated SQL

### Requirement: GROUP BY and Aggregation
The system SHALL support GROUP BY and aggregate functions.

#### Scenario: GROUP BY clause
- **WHEN** user specifies `groupBy` array
- **THEN** system SHALL generate SQL GROUP BY clause

#### Scenario: Aggregate functions
- **WHEN** user specifies `aggregates` array
- **THEN** system SHALL support `COUNT`, `SUM`, `AVG`, `MIN`, `MAX` functions

#### Scenario: Aggregate alias
- **WHEN** user specifies aggregate with `as` property
- **THEN** system SHALL generate SQL AS clause for the aggregate

#### Scenario: HAVING clause
- **WHEN** user specifies `having` object with GROUP BY
- **THEN** system SHALL generate SQL HAVING clause with same operator support as WHERE

### Requirement: db_update Tool
The system SHALL provide a `db_update` tool for updating rows.

#### Scenario: Basic update
- **WHEN** user calls `db_update` with `table`, `set`, and `where`
- **THEN** system SHALL generate and execute SQL UPDATE statement

#### Scenario: Expression values
- **WHEN** user specifies SET field with `{ "expr": "NOW()" }`
- **THEN** system SHALL use SQL expression instead of parameterized value

#### Scenario: Safe expressions only
- **WHEN** user attempts unsafe SQL expression
- **THEN** system SHALL throw an error
- **AND** only allow: `NOW()`, `CURRENT_DATE()`, `CURRENT_TIMESTAMP()`, `CURRENT_TIME()`, `NULL`

### Requirement: Batch Insert
The system SHALL support inserting multiple rows in a single INSERT statement.

#### Scenario: Batch insert
- **WHEN** user calls `db_insert` with array of row objects
- **THEN** system SHALL generate single INSERT statement with multiple VALUES

#### Scenario: Column consistency
- **WHEN** user provides rows with different columns
- **THEN** system SHALL throw an error

### Requirement: ORDER BY with multiple columns
The system SHALL support ORDER BY with multiple columns.

#### Scenario: Array ORDER BY in enhanced mode
- **WHEN** user specifies `orderBy` as array AND uses enhanced features (WHERE operators, JOIN, GROUP BY)
- **THEN** system SHALL generate SQL ORDER BY with multiple columns

#### Scenario: Single ORDER BY in legacy mode
- **WHEN** user specifies `orderBy` as object without enhanced features
- **THEN** system SHALL generate SQL ORDER BY with single column
