# Uvic CSC 370, Fall 2026
## Project: Movie Rating System

This project is a movie rating database built using MySQL. It allows users to rate and review movies while storing information about movies, genres, actors, directors, and production studios.

The database consists of 11 tables connected through primary and foreign keys. It uses SQL queries to retrieve movie information, manage user ratings, and calculate average ratings. Constraints are used to maintain data integrity and manage relationships between tables.

## Run the submission

Use MySQL 8.0.18 or newer and Node.js 22.9 or newer. From the project directory, open the MySQL client with `mysql -u root -p` (or use a database account with setup permissions). Run these commands at the MySQL prompt on a fresh database:

```sql
SOURCE sql/schema.sql
SOURCE sql/sample_data.sql
SOURCE sql/queries.sql
```

Install the app dependencies with `npm ci` (`npm.cmd ci` in Windows PowerShell). Create a local `.env` file with the connection details for your MySQL instance:

```dotenv
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD="your MySQL password"
```

If MySQL requires an RSA key for password authentication, set `DB_SERVER_PUBLIC_KEY` to the path of the trusted MySQL server public key in PEM format.

Run `npm start` (`npm.cmd start` in Windows PowerShell) in an interactive terminal. Browse the catalog by title or leave the search blank to list all movies. Register an app account, sign in, and choose **Rate a movie** using its catalog ID. Submitting another rating for the same movie updates your score and review. A blank review is stored as SQL `NULL`. MySQL credentials in the local configuration are separate from the app accounts, whose passwords are stored as salted scrypt hashes. The seeded accounts are disabled for sign-in.

Choose **View ratings** and enter a catalog ID to see every submitted score, reviewer username, and comment. View ratings is available from the main menu before and after signing in. Ratings with a missing review display **No comment**.

## Demonstrate NULL handling

- Glass City has missing metadata and no seeded ratings. The aggregate returns a `NULL` average and a count of zero. The catalog shows **Unknown** for its release date and **Unrated** for its user average.
- The recent-feature condition is `UNKNOWN` for Glass City, whose date and runtime are both missing. It is `FALSE` for A Summer Recipe, whose release date is before 2020 and whose runtime is missing.
- Outer joins retain Animation with no linked movies and Glass City with no cast credits. The review query only returns rows with a written review.

## Benchmark the larger dataset

Run `npm run benchmark` (`npm.cmd run benchmark` in Windows PowerShell) using the same connection configuration. It generates 5,000 movies and 20,000 ratings, then grows the dataset to 50,000 movies and 200,000 ratings. Every fifth generated movie has no ratings and a missing release date. The script checks counts, averages, NULLs, and agreement between the two query results, then rolls back the generated data.

The catalog selects a 20-movie page before joining ratings. The benchmark compares it with a query that aggregates ratings across the catalog before applying the page limit. It reports medians of seven warmed runs for each query and prints the catalog's `EXPLAIN ANALYZE` plan. Timings measure a page of matching movies and will vary with data distribution and hardware.

Measured locally on MySQL 8.4.13:

| Generated movies | Generated ratings | Full aggregation | Page first |
| ---: | ---: | ---: | ---: |
| 5,000 | 20,000 | 17.44 ms | 0.54 ms |
| 50,000 | 200,000 | 178.55 ms | 0.46 ms |

Both queries returned identical results at each size. MySQL used the existing `Ratings.movie_id` index for 20 lookups per catalog page.

