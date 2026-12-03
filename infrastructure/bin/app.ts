import { App, CfnParameter, CliCredentialsStackSynthesizer, Stack, Tags } from "aws-cdk-lib";
import { CfnBudget } from "aws-cdk-lib/aws-budgets";

const budgetAlertEmail = process.env.BUDGET_ALERT_EMAIL?.trim() || undefined;
const app = new App();
const budgetStack = new Stack(app, "storyverse-budget", {
  env: { region: "us-east-1" },
  synthesizer: new CliCredentialsStackSynthesizer(),
});
const projectTag = { key: "Project", value: "storyverse" };
Tags.of(budgetStack).add(projectTag.key, projectTag.value, {
  excludeResourceTypes: ["AWS::Budgets::Budget"],
});

const alertEmail = new CfnParameter(budgetStack, "BudgetAlertEmail", {
  type: "String",
  description: "Email address for StoryVerse budget alerts.",
  // The email is visible in the generated CloudFormation template, even with noEcho.
  default: budgetAlertEmail,
  noEcho: true,
});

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
    subscribers: [{ subscriptionType: "EMAIL", address: alertEmail.valueAsString }],
  })),
});
