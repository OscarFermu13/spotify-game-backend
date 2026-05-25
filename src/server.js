const prisma = require('./prisma/client');
const app = require('./app');
const { PORT } = require('./config');

async function main() {
  try {
    await prisma.$connect();
    console.log('Database connected');
  } catch (err) {
    console.error('Failed to connect to database:', err.message);
    process.exit(1);
  }

  app.listen(PORT, () => console.log(`Server running on ${PORT}`));
}

main();
