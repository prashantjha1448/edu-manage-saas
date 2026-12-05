import pg from 'pg'

export const pool = new pg.Pool({
    connectionString : process.env.NEON_DATABASE_URL })

pool.on('error', (err) => {
    console.error('Unexpected idle DB client error:', err.message)
})


export const TestDB = async ()=>{
    const res = await pool.query('SELECT NOW()');
    console.log('NEON DB connected at ', res.rows[0].now)
}

