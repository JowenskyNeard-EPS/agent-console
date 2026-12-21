import type { FastifyServerOptions } from 'fastify';

type LoggerSetting = FastifyServerOptions['logger'];
type TrustProxySetting = FastifyServerOptions['trustProxy'];

// Fastify 5 no longer accepts a hop count for trustProxy: a number now trusts nothing. This
// function trusts exactly the nearest `trustProxyHops` addresses, counting from the socket,
// which is what a hop count meant. With 0 nothing is trusted and X-Forwarded-For is ignored.
export function buildTrustProxy(trustProxyHops: number): TrustProxySetting {
  if (trustProxyHops <= 0) {
    return false;
  }
  return (_address: string, hopIndex: number): boolean => hopIndex < trustProxyHops;
}

type LoggedRequest = {
  method: string;
  url: string;
};

// Fastify's default request log includes the client address and port. Ours keeps only the
// method and url, so no address reaches a log line.
export function serializeRequestForLog(request: LoggedRequest): LoggedRequest {
  return { method: request.method, url: request.url };
}

export function withPrivateRequestLog(logger: LoggerSetting): LoggerSetting {
  if (logger === undefined || logger === false) {
    return logger;
  }
  if (logger === true) {
    return { serializers: { req: serializeRequestForLog } };
  }
  return {
    ...logger,
    serializers: { ...logger.serializers, req: serializeRequestForLog },
  };
}
