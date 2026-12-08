import { input, password, select } from '@inquirer/prompts';
import { catalogSql, connect } from './db.mjs';
import { hashPassword, verifyPassword } from './passwords.mjs';

const askPassword = () => password({ message: 'Password', mask: '*' });

async function register(db) {
    const username = await input({
        message: 'Username (3–50 letters, numbers or underscores)',
        validate: value => /^[a-zA-Z0-9_]{3,50}$/.test(value) || 'Enter a valid username.',
    });
    const email = await input({
        message: 'Email',
        validate: value => (value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
            || 'Enter a valid email.',
    });
    const secret = await password({
        message: 'Password (12–128 characters)',
        mask: '*',
        validate: value => (value.length >= 12 && value.length <= 128)
            || 'Use 12–128 characters.',
    });
    const hash = await hashPassword(secret);
    try {
        await db.execute('INSERT INTO Users (username, email, password) VALUES (?, ?, ?)',
            [username, email, hash]);
        console.log('Account created. Sign in to rate movies.');
    } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
        console.log('That username or email is already registered.');
    }
}

async function login(db) {
    const username = await input({ message: 'Username' });
    const secret = await askPassword();
    const [[user]] = await db.execute(
        'SELECT user_id, username, password FROM Users WHERE username = ?', [username],
    );
    if (await verifyPassword(secret, user?.password)) {
        console.log(`Signed in as ${user.username}.`);
        return user.user_id;
    }
    console.log('Invalid username or password.');
    return null;
}

async function browse(db) {
    const title = await input({ message: 'Search title (blank for all movies)' });
    const pattern = `%${title.replace(/[!%_]/g, '!$&')}%`;
    let cursor = -2147483649;
    while (true) {
        const [movies] = await db.execute(catalogSql, [cursor, pattern]);
        if (movies.length === 0) {
            console.log('No more matching movies.');
            return;
        }
        console.table(movies.map(movie => ({
            ID: movie.movie_id,
            Title: movie.title,
            Released: movie.release_date ?? 'Unknown',
            'Source average': movie.source_rating_average ?? 'Unavailable',
            'User average': movie.user_rating_average ?? 'Unrated',
            Ratings: movie.user_rating_count,
        })));
        if (movies.length < 20 || await select({
            message: 'Browse',
            choices: [{ name: 'Next page', value: true }, { name: 'Back to menu', value: false }],
        }) === false) return;
        cursor = movies.at(-1).movie_id;
    }
}

async function chooseMovie(db) {
    const movieId = Number(await input({
        message: 'Movie ID',
        validate: value => (/^-?\d+$/.test(value) && Number(value) >= -2147483648
            && Number(value) <= 2147483647) || 'Enter a valid movie ID.',
    }));
    const [[movie]] = await db.execute(
        'SELECT movie_id, title FROM Movies WHERE movie_id = ?', [movieId],
    );
    if (!movie) console.log('Movie not found.');
    return movie;
}

async function viewRatings(db) {
    const movie = await chooseMovie(db);
    if (!movie) return;

    const [ratings] = await db.execute(`
        SELECT u.username, r.rating, r.review
        FROM Ratings AS r
        JOIN Users AS u ON u.user_id = r.user_id
        WHERE r.movie_id = ?
        ORDER BY r.rating_date DESC, r.user_id
    `, [movie.movie_id]);

    console.log(`\nRatings for ${movie.title}`);
    if (ratings.length === 0) console.log('No ratings yet.');
    for (const { username, rating, review } of ratings) {
        console.log(`\n${username} · ${rating}/5`);
        console.log(review ?? 'No comment');
    }
}

async function rate(db, userId) {
    const movie = await chooseMovie(db);
    if (!movie) return;
    const score = await input({
        message: `Rating for ${movie.title} (1–5, up to one decimal place, replaces your prior rating)`,
        validate: value => (/^[1-5](\.\d)?$/.test(value) && Number(value) <= 5)
            || 'Enter a rating from 1 to 5.',
    });
    const review = (await input({
        message: 'Review (optional, blank clears your previous review)',
        validate: value => Buffer.byteLength(value) <= 65535 || 'The review is too long.',
    })).trim();
    await db.execute(`
        INSERT INTO Ratings (user_id, movie_id, rating, review)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE rating = ?, review = ?, rating_date = CURRENT_TIMESTAMP
    `, [userId, movie.movie_id, score, review || null, score, review || null]);
    console.log('Rating saved.');
}

let db;
try {
    db = await connect();
    let userId = null;
    while (true) {
        const action = await select({
            message: 'Movie Rating System',
            choices: [
                { name: 'Browse movies', value: 'browse' },
                { name: 'View ratings', value: 'ratings' },
                ...(userId === null
                    ? [{ name: 'Register', value: 'register' }, { name: 'Sign in', value: 'login' }]
                    : [{ name: 'Rate a movie', value: 'rate' }, { name: 'Sign out', value: 'logout' }]),
                { name: 'Exit', value: 'exit' },
            ],
        });
        if (action === 'exit') break;
        if (action === 'browse') await browse(db);
        if (action === 'ratings') await viewRatings(db);
        if (action === 'register') await register(db);
        if (action === 'login') userId = await login(db);
        if (action === 'rate') await rate(db, userId);
        if (action === 'logout') userId = null;
    }
} catch (error) {
    if (error.name !== 'ExitPromptError') {
        console.error(`Application error (${error.code ?? error.name}). Check MySQL and your database settings.`);
        process.exitCode = 1;
    }
} finally {
    await db?.end();
}
