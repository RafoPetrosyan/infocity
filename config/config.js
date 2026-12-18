require('dotenv').config();

// The same .env-driven connection is used for every environment, so
// `sequelize-cli ... --env production` (or NODE_ENV=production) works on the
// server exactly like `development` does locally: the server's own .env decides
// which database is targeted.
const connection = {
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  dialect: 'postgres',
};

module.exports = {
  development: connection,
  test: connection,
  production: connection,
};
