import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import type { IFunction } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";

export class HealthFunction extends Construct {
  public readonly lambda: IFunction;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    // Get the absolute path to the repository root.
    const projectRoot = fileURLToPath(new URL("../../../../", import.meta.url));
    
    // Lambda creates the default CloudWatch log group on its first invocation.
    // CloudWatch retains those logs indefinitely by default.
    this.lambda = new NodejsFunction(this, "Function", {
      functionName: "storyverse-health",
      runtime: Runtime.NODEJS_26_X,
      // entry is the path to the TypeScript file that contains the Lambda handler function - esbuild will bundle this file and its dependencies into a single JavaScript file that will be deployed to AWS Lambda
      entry: join(projectRoot, "services/backend/src/handlers/health.ts"),
      // esbuild bundles only the dependencies this lambda uses
      depsLockFilePath: join(projectRoot, "pnpm-lock.yaml"),
    });
  }
}
