export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'CHH School Management System API',
    version: '1.0.0',
    description:
      'Multi-tenant school management SaaS REST API (PostgreSQL source of truth, MongoDB notifications/audit logs).',
  },
  servers: [{ url: '/api/v1', description: 'API v1 base path' }],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      ContextTypeHeader: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Context-Type',
      },
      ContextIdHeader: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Context-Id',
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Liveness probe',
        responses: { 200: { description: 'Service is running' } },
      },
    },
    '/health/ready': {
      get: {
        summary: 'Readiness probe (PostgreSQL connectivity)',
        responses: {
          200: { description: 'Ready' },
          503: { description: 'Database unavailable' },
        },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Web portal password login (issues clientType=web JWT)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['identifier', 'password'],
                properties: {
                  identifier: { type: 'string', example: 'admin@chhdemo.edu.in' },
                  password: { type: 'string' },
                  schoolCode: { type: 'string', example: 'CHH-DEMO' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Authenticated' },
          400: { description: 'Validation failed' },
          401: { description: 'Invalid credentials' },
          429: { description: 'Locked after too many failed attempts or rate limited' },
        },
      },
    },
    '/auth/mobile/login': {
      post: {
        summary: 'Mobile app password login (rejects admin-only with 403, strips admin for dual-role)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['identifier', 'password'],
                properties: {
                  identifier: { type: 'string', example: 'dual@chhdemo.edu.in' },
                  password: { type: 'string' },
                  schoolCode: { type: 'string', example: 'CHH-DEMO' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Authenticated for mobile contexts' },
          403: { description: 'Admin access web par hai' },
          429: { description: 'Locked or rate limited' },
        },
      },
    },
    '/auth/refresh': {
      post: {
        summary: 'Rotate refresh token and preserve clientType claim',
        responses: { 200: { description: 'New accessToken issued' }, 401: { description: 'Invalid/expired token' } },
      },
    },
    '/auth/logout': {
      post: {
        summary: 'Revoke refresh token cookie session',
        responses: { 200: { description: 'Logged out' } },
      },
    },
    '/auth/me': {
      get: {
        summary: 'Current authenticated user and active school roles',
        security: [{ BearerAuth: [] }],
        responses: { 200: { description: 'User profile & roles' }, 401: { description: 'Unauthorized' } },
      },
    },
    '/me/contexts': {
      get: {
        summary: 'List all active contexts (teacher, student, parent+children, guard, driver)',
        security: [{ BearerAuth: [] }],
        responses: { 200: { description: 'Verified user contexts' }, 401: { description: 'Unauthorized' } },
      },
    },
  },
};

export const renderDocsHtml = () => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${openApiSpec.info.title} - API Docs</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; color: #1f2937; }
    h1 { margin-bottom: 0.25rem; }
    .meta { color: #4b5563; margin-bottom: 1.5rem; }
    .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 1rem; margin-bottom: 0.75rem; }
    .method { display: inline-block; font-weight: 700; font-size: 0.8rem; padding: 0.15rem 0.5rem; border-radius: 4px; background: #eff6ff; color: #1d4ed8; margin-right: 0.5rem; }
    code { background: #f3f4f6; padding: 0.1rem 0.35rem; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>${openApiSpec.info.title}</h1>
  <p class="meta">Version ${openApiSpec.info.version} &middot; OpenAPI JSON: <a href="/api/v1/docs.json"><code>/api/v1/docs.json</code></a></p>
  ${Object.entries(openApiSpec.paths)
    .map(([routePath, methods]) =>
      Object.entries(methods)
        .map(
          ([method, meta]) =>
            `<div class="card"><span class="method">${method.toUpperCase()}</span><code>/api/v1${routePath}</code><p>${meta.summary}</p></div>`
        )
        .join('')
    )
    .join('')}
</body>
</html>`;
