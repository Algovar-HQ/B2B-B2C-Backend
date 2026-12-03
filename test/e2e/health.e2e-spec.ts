import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { type App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { setupSwagger } from '../../src/common/swagger/swagger.setup';
import { PrismaService } from '../../src/database/prisma.service';

describe('Health & Foundation (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const mockCheckConnection =
    jest.fn<() => Promise<{ status: 'up' | 'down'; latency_ms: number }>>();

  beforeAll(async () => {
    mockCheckConnection.mockResolvedValue({ status: 'up', latency_ms: 2 });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        checkConnection: mockCheckConnection,
        onModuleInit: jest.fn(),
        onModuleDestroy: jest.fn(),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    setupSwagger(app, config);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns liveness payload and x-request-id', async () => {
    const response = await request(app!.getHttpServer()).get('/api/v1/health').expect(200);

    expect(response.headers['x-request-id']).toBeDefined();
    expect(response.body).toEqual(
      expect.objectContaining({
        status: 'ok',
        environment: 'test',
        uptime_seconds: expect.any(Number),
      }),
    );
  });

  it('GET /api/v1/health/ready returns 200 when database check is up', async () => {
    mockCheckConnection.mockResolvedValueOnce({ status: 'up', latency_ms: 3 });

    const response = await request(app!.getHttpServer()).get('/api/v1/health/ready').expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({
        status: 'ok',
        checks: {
          database: {
            status: 'up',
            latency_ms: 3,
          },
        },
      }),
    );
  });

  it('GET /api/v1/health/ready returns 503 structured error when database is down', async () => {
    mockCheckConnection.mockResolvedValueOnce({ status: 'down', latency_ms: 10 });

    const response = await request(app!.getHttpServer()).get('/api/v1/health/ready').expect(503);

    expect(response.body).toEqual(
      expect.objectContaining({
        success: false,
        status_code: 503,
        error: expect.objectContaining({
          code: 'SERVICE_UNAVAILABLE',
        }),
      }),
    );
  });

  it('GET /api/v1/nonexistent returns structured 404 error response', async () => {
    const response = await request(app!.getHttpServer())
      .get('/api/v1/nonexistent')
      .set('x-request-id', 'e2e-trace-404')
      .expect(404);

    expect(response.body).toEqual(
      expect.objectContaining({
        success: false,
        status_code: 404,
        request_id: 'e2e-trace-404',
        path: '/api/v1/nonexistent',
        error: expect.objectContaining({
          code: 'NOT_FOUND',
        }),
      }),
    );
  });

  it('GET /docs-json exposes Swagger OpenAPI document', async () => {
    const response = await request(app!.getHttpServer()).get('/docs-json').expect(200);
    expect(response.body).toEqual(
      expect.objectContaining({
        openapi: expect.any(String),
        paths: expect.objectContaining({
          '/api/v1/health': expect.any(Object),
        }),
      }),
    );
  });
});
