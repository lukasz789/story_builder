export async function handler() {
  return {
    statusCode: 200,
    headers: { "content-type": "application/json" },
    // env configured in infrastructure/bin/app.ts
    body: JSON.stringify({ status: "ok", region: process.env.AWS_REGION }),
  };
}
