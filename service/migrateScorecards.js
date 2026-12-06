const { connectDatabase, getDatabaseClient, closeDatabase } = require('./database');
const { migrateScorecards } = require('./scorecardMigration');

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => !['--check', '--apply'].includes(arg)) || args.length > 1) {
    throw new Error('Usage: node service/migrateScorecards.js [--check|--apply]');
  }
  const database = await connectDatabase();
  const report = await migrateScorecards(database, getDatabaseClient(), { apply: args[0] === '--apply' });
  console.log(JSON.stringify(report, null, 2));
}
main().catch(() => {
  console.error('Scorecard migration failed. Check database access and saved answer validity. Stop app writers before applying.');
  process.exitCode = 1;
}).finally(closeDatabase);
