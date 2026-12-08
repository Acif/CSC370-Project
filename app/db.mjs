import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';

export async function connect() {
    const publicKeyPath = process.env.DB_SERVER_PUBLIC_KEY;
    return mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: 'movie_rating_system',
        dateStrings: true,
        serverPublicKey: publicKeyPath ? await readFile(publicKeyPath, 'utf8') : undefined,
    });
}

// Page the catalog before aggregating so each request looks up ratings
// for at most 20 movie IDs using the Ratings foreign-key index.
export const catalogSql = `
    WITH movie_page AS (
        SELECT movie_id, title, release_date, source_rating_average
        FROM Movies
        WHERE movie_id > ? AND title LIKE ? ESCAPE '!'
        ORDER BY movie_id
        LIMIT 20
    )
    SELECT m.movie_id, m.title, m.release_date, m.source_rating_average,
           ROUND(AVG(r.rating), 2) AS user_rating_average,
           COUNT(r.movie_id) AS user_rating_count
    FROM movie_page AS m
    LEFT JOIN Ratings AS r ON r.movie_id = m.movie_id
    GROUP BY m.movie_id, m.title, m.release_date, m.source_rating_average
    ORDER BY m.movie_id
`;
