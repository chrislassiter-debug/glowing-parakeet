import http from 'node:http';
import { config } from './config/env';
import { createLogger } from './util/logger';
import { createApp } from './server/app';
import { attachWebSocketServer } from './server/ws';
import { startCalendarSync } from './calendar/calendarSync';

const log = createLogger('main');

function main(): void {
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
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
