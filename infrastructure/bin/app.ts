import { App, CliCredentialsStackSynthesizer, Stack } from "aws-cdk-lib";
import { CfnBudget } from "aws-cdk-lib/aws-budgets";

const awsRegion = process.env.AWS_REGION?.trim();
if (!awsRegion) {
  throw new Error("Set AWS_REGION before synthesizing the budget stack.");
}

// The alert email is written into the generated CloudFormation template.
const budgetAlertEmail = process.env.BUDGET_ALERT_EMAIL?.trim();
if (!budgetAlertEmail) {
  throw new Error("Set BUDGET_ALERT_EMAIL before synthesizing the budget stack.");
}

const app = new App();
const budgetStack = new Stack(app, "storyverse-budget", {
  env: { region: awsRegion },
  synthesizer: new CliCredentialsStackSynthesizer(), // skip CDK bootstrap process ; not needed for simple Budget setup
});
const projectTag = { key: "Project", value: "storyverse" };

// TODO: Filter this budget by the Project=storyverse cost allocation tag once it is active.
new CfnBudget(budgetStack, "MonthlyCostBudget", {
  resourceTags: [projectTag],
  budget: {
    budgetName: "storyverse-monthly",
    budgetType: "COST",
    timeUnit: "MONTHLY",
    budgetLimit: { amount: 5, unit: "USD" },
    costTypes: { includeCredit: true },
  },
  notificationsWithSubscribers: [0.1, 4, 5].map((threshold) => ({
    notification: {
      comparisonOperator: "GREATER_THAN",
      notificationType: "ACTUAL",
      threshold,
      thresholdType: "ABSOLUTE_VALUE",
    },
    subscribers: [{ subscriptionType: "EMAIL", address: budgetAlertEmail }],
  })),
});
