import { jest } from '@jest/globals';
import { type AppConfigService } from '../common/config/app-config.service';
import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  const createService = () => {
    const config = {
      databaseUrl: 'postgresql://postgres:postgres@localhost:5432/b2b_b2c_test',
    } as AppConfigService;
    return new PrismaService(config);
  };

  it('reports database status as up when SELECT 1 succeeds', async () => {
    const service = createService();
    jest.spyOn(service, '$queryRaw').mockResolvedValueOnce([{ '?column?': 1 }] as never);

    const result = await service.checkConnection();
    expect(result.status).toBe('up');
    expect(typeof result.latency_ms).toBe('number');
  });

  it('reports database status as down when SELECT 1 fails', async () => {
    const service = createService();
    jest.spyOn(service, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));

    const result = await service.checkConnection();
    expect(result.status).toBe('down');
    expect(typeof result.latency_ms).toBe('number');
  });
});
