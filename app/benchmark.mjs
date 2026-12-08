import assert from 'node:assert/strict';
import { connect, catalogSql } from './db.mjs';

const firstMovie = 2000000000;
const users = [-101, -102, -103, -104, -105];
const baselineSql = `
    WITH rating_summary AS (
        SELECT movie_id, ROUND(AVG(rating), 2) AS user_rating_average,
               COUNT(*) AS user_rating_count
        FROM Ratings
        GROUP BY movie_id
    )
    SELECT m.movie_id, m.title, m.release_date, m.source_rating_average,
           r.user_rating_average, COALESCE(r.user_rating_count, 0) AS user_rating_count
    FROM Movies AS m
    LEFT JOIN rating_summary AS r ON r.movie_id = m.movie_id
    WHERE m.movie_id > ? AND m.title LIKE ? ESCAPE '!'
    ORDER BY m.movie_id
    LIMIT 20
`;

async function insertMovies(db, start, end) {
    for (let offset = start; offset < end; offset += 1000) {
        const movies = [];
        const ratings = [];
        for (let index = offset; index < Math.min(end, offset + 1000); index++) {
            const id = firstMovie + index;
            movies.push([id, `Benchmark Movie ${id}`, index % 5 === 0 ? null : '2024-01-01']);
            if (index % 5 !== 0) {
                for (const [position, user] of users.entries()) {
                    ratings.push([user, id, position + 1]);
                }
            }
        }
        await db.query('INSERT INTO Movies (movie_id, title, release_date) VALUES ?', [movies]);
        await db.query('INSERT INTO Ratings (user_id, movie_id, rating) VALUES ?', [ratings]);
    }
}

async function medianTime(db, sql, params) {
    await db.execute(sql, params);
    const samples = [];
    for (let sample = 0; sample < 7; sample++) {
        const start = performance.now();
        await db.execute(sql, params);
        samples.push(performance.now() - start);
    }
    return samples.sort((a, b) => a - b)[3].toFixed(2);
}

const db = await connect();
try {
    await db.beginTransaction();
    const [[{ version }]] = await db.query('SELECT VERSION() AS version');
    console.log(`Database version ${version}`);
    await db.query('INSERT INTO Users (user_id, username, password, email) VALUES ?', [
        users.map(id => [id, `benchmark_${-id}`, 'DISABLED', `bench${-id}@example.invalid`]),
    ]);
    for (const [start, size] of [[0, 5000], [5000, 50000]]) {
        await insertMovies(db, start, size);
        const lastMovie = firstMovie + size - 1;
        const [[movies]] = await db.execute(
            'SELECT COUNT(*) AS total FROM Movies WHERE movie_id BETWEEN ? AND ?',
            [firstMovie, lastMovie],
        );
        const [[ratings]] = await db.execute(
            'SELECT COUNT(*) AS total FROM Ratings WHERE movie_id BETWEEN ? AND ?',
            [firstMovie, lastMovie],
        );
        assert.equal(movies.total, size);
        assert.equal(ratings.total, size * 4);

        const params = [firstMovie - 1, '%Benchmark Movie%'];
        const [actual] = await db.execute(catalogSql, params);
        const [expected] = await db.execute(baselineSql, params);
        assert.deepEqual(actual, expected);
        assert.equal(actual.length, 20);
        for (const [index, movie] of actual.entries()) {
            const unrated = index % 5 === 0;
            assert.equal(movie.movie_id, firstMovie + index);
            assert.equal(movie.release_date, unrated ? null : '2024-01-01');
            assert.equal(movie.user_rating_count, unrated ? 0 : 5);
            assert.equal(movie.user_rating_average, unrated ? null : '3.00');
        }
        console.log(`\n${size} generated movies, ${ratings.total} generated ratings`);
        console.log(`Median of 7 runs (ms), full aggregation: ${await medianTime(db, baselineSql, params)}`);
        console.log(`Median of 7 runs (ms), page first: ${await medianTime(db, catalogSql, params)}`);
        const [plan] = await db.execute(`EXPLAIN ANALYZE ${catalogSql}`, params);
        console.log(Object.values(plan[0])[0]);
    }
} finally {
    try {
        await db.rollback();
    } finally {
        await db.end();
    }
}
