import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { type Express } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppConfigService } from './common/config/app-config.service';
import { setupSwagger } from './common/swagger/swagger.setup';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  const config = app.get(AppConfigService);

  if (config.trustProxy) {
    (app.getHttpAdapter().getInstance() as Express).set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix(config.apiPrefix);
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
  });
  app.enableShutdownHooks();

  setupSwagger(app, config);

  await app.listen(config.port);
  logger.log(
    `${config.appName} listening on http://localhost:${config.port}/${config.apiPrefix} (${config.nodeEnv})`,
  );
}

void bootstrap();
