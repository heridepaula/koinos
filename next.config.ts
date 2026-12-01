import type { NextConfig } from "next";

// Cabeçalhos de segurança aplicados a todas as rotas.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

// Na Vercel, a produção responde em vários endereços (*.vercel.app), mas o login (cookies e retorno
// do OAuth) só funciona no domínio do BETTER_AUTH_URL: as páginas redirecionam para ele.
// /api fica de fora porque o cron da Vercel chama um endereço *.vercel.app e não segue redirects.
const canonicalHost =
  process.env.VERCEL_ENV === "production" && process.env.BETTER_AUTH_URL
    ? new URL(process.env.BETTER_AUTH_URL).host
    : null;

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  poweredByHeader: false,
  // Fora do bundle para a instrumentação do OpenTelemetry alcançar o pacote no require (o
  // mongodb e o mongoose o Next já deixa de fora).
  serverExternalPackages: ["ioredis"],
  experimental: {
    // Sem o cache em disco do Turbopack no build: na Vercel, com o cache restaurado do deploy
    // anterior, o CSS saiu com o conteúdo antigo. O build fica uns segundos mais lento, mas
    // sempre compila do zero.
    turbopackFileSystemCacheForBuild: false,
    // Upload dos extratos da B3: até 3 planilhas de 2 MB (a Vercel aceita até 4,5 MB por requisição).
    serverActions: { bodySizeLimit: "4mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      ...(canonicalHost
        ? [
            {
              source: "/:path((?!api/|_next/).*)",
              missing: [{ type: "host" as const, value: canonicalHost.replaceAll(".", "\\.") }],
              destination: `https://${canonicalHost}/:path`,
              permanent: false,
            },
          ]
        : []),
      { source: "/", destination: "/dashboard", permanent: false },
      // A importação da B3 virou a página da atualização, com os três extratos.
      { source: "/transacoes/importar", destination: "/atualizacao-b3", permanent: false },
      // As posições encerradas saíram do Dashboard para uma página própria, com o IR à parte.
      { source: "/dashboard/encerradas", destination: "/encerradas", permanent: false },
      // "Para onde foi" virou a página Gastos (comitê de 2026-11-29); a query (?mes=, ?abrir=) segue.
      {
        source: "/fluxo-de-caixa/para-onde-foi",
        destination: "/fluxo-de-caixa/gastos",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
