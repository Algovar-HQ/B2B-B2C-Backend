import { type INestApplication, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { type AppConfigService } from '../config/app-config.service';
import { ApiErrorResponseDto } from '../errors/api-error-response.dto';

export function setupSwagger(app: INestApplication, config: AppConfigService): void {
  if (!config.swaggerEnabled) {
    return;
  }

  const logger = new Logger('SwaggerSetup');

  const swaggerConfig = new DocumentBuilder()
    .setTitle(config.appName)
    .setDescription(
      'Production-oriented NestJS Modular Monolith Backend Starter API with PostgreSQL, Prisma 7, Zod validation, and JWT rotating refresh tokens.',
    )
    .setVersion(config.appVersion)
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter JWT access token',
      },
      'JWT-auth',
    )
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig, {
    extraModels: [ApiErrorResponseDto],
  });

  SwaggerModule.setup(config.swaggerPath, app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  logger.log(`Swagger documentation available at /${config.swaggerPath}`);
}
