import { Stack } from "aws-cdk-lib";
import type { StackProps } from "aws-cdk-lib";
import { CfnBudget } from "aws-cdk-lib/aws-budgets";
import type { Construct } from "constructs";

interface BudgetStackProps extends StackProps {
  alertEmail: string;
}

export class BudgetStack extends Stack {
  constructor(scope: Construct, id: string, props: BudgetStackProps) {
    super(scope, id, props);

    // TODO: Filter this budget by the Project=storyverse cost allocation tag once it is active.
    new CfnBudget(this, "MonthlyCostBudget", {
      resourceTags: [{ key: "Project", value: "storyverse" }],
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
        subscribers: [{ subscriptionType: "EMAIL", address: props.alertEmail }],
      })),
    });
  }
}
