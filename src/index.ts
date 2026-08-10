import http from 'node:http';
import { config } from './config/env';
import { createLogger } from './util/logger';
import { createApp } from './server/app';
import { attachWebSocketServer } from './server/ws';
import { startCalendarSync } from './calendar/calendarSync';
import { meetingStore } from './store/meetingStore';
import { PostgresPersistence } from './store/persistence';

const log = createLogger('main');

async function main(): Promise<void> {
  const persistence = config.database.url ? new PostgresPersistence(config.database.url) : null;
  await meetingStore.init(persistence);

  const app = createApp();
  const server = http.createServer(app);
  attachWebSocketServer(server);

  server.listen(config.port, () => {
    log.info(`Goose meeting bot listening on :${config.port}`);
    log.info(`features: ${JSON.stringify(config.features)}`);
    if (!config.features.recall) log.warn('Recall.ai disabled — bots will not join real meetings');
    if (!config.features.calendar) log.warn('Google Calendar disabled — no auto-join from calendar');
    if (!config.features.goose) log.warn('Anthropic disabled — Goose live chat & notes inactive');
    startCalendarSync();
  });

  const shutdown = () => {
    log.info('shutting down');
    server.close(() => {
      // Let queued writes reach the database before the process exits.
      void meetingStore
        .flush()
        .then(() => persistence?.close())
        .finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  log.error('failed to start', err);
  process.exit(1);
});
