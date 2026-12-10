import { HttpApi, HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type { IFunction } from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";

interface ApiGatewayProps {
  healthFunction: IFunction;
}

export class ApiGateway extends Construct {
  public readonly endpoint: string;

  constructor(scope: Construct, id: string, props: ApiGatewayProps) {
    super(scope, id);

    const api = new HttpApi(this, "HttpApi", {
      apiName: "storyverse-api",
    });

    api.addRoutes({
      path: "/health",
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration("HealthIntegration", props.healthFunction),
    });
    
    this.endpoint = api.apiEndpoint;
  }
}
