import { CfnOutput, Stack, Tags } from "aws-cdk-lib";
import type { StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import { ApiGateway } from "./constructs/apigateway";
import { HealthFunction } from "./constructs/health-function";

export class BackendStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);

    // TODO: for now dummy health function is used, later more functions will be added to the API Gateway
    const health = new HealthFunction(this, "Health");

    const api = new ApiGateway(this, "ApiGateway", {
      healthFunction: health.lambda,
    });

    // Applies to all resources in this stack that support tags.
    Tags.of(this).add("Project", "storyverse");
    
    new CfnOutput(this, "ApiBaseUrl", { value: api.endpoint });
    new CfnOutput(this, "HealthUrl", { value: `${api.endpoint}/health` });
  }
}
