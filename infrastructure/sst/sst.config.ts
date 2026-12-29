// https://sst.dev/docs/reference/config/

// Include the types from .sst/platform/config.d.ts during TypeScript compilation.
/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  // Configure the SST application and AWS provider before defining resources.
  app() {
    const awsRegion = process.env.AWS_REGION?.trim();
    if (!awsRegion) {
      throw new Error('Set AWS_REGION before running SST.');
    }

    return {
      name: 'storyverse-web',
      home: 'aws',
      providers: {
        aws: {
          region: awsRegion,
          defaultTags: {
            tags: { Project: 'storyverse' },
          },
        },
      },
    };
  },
  // Define the infrastructure required to host the Next.js application.
  async run() {
    // CDK creates the secret and exposes its ARN through ApiOriginSecretArn.
    // Only the ARN is passed to SST, never the secret value.
    const apiOriginSecretArn = process.env.API_ORIGIN_SECRET_ARN?.trim();

    // Define AWS hosting for the Next.js frontend using CloudFront, S3, and Lambda.
    const web = new sst.aws.Nextjs('Web', {
      path: '../../apps/web',
      // Use the local OpenNext CLI version pinned in apps/web/package.json.
      buildCommand: 'pnpm exec open-next build',
      // Make backend configuration available to the Next.js server.
      environment: {
        API_URL: process.env.API_URL ?? '',
        API_ORIGIN_SECRET_ARN: apiOriginSecretArn ?? '',
      },

      /*
       * Knowing the secret ARN does not grant access to its value.
       * The Next.js server Lambda also needs IAM permission to read it
       * from Secrets Manager at runtime.
       *
       * Grant access only when the secret ARN is configured.
       * Public reads do not require this secret.
       */
      permissions: apiOriginSecretArn
        ? [
            {
              actions: ['secretsmanager:GetSecretValue'],
              resources: [apiOriginSecretArn],
            },
          ]
        : [],
    });

    return { FrontendUrl: web.url };
  },
});
