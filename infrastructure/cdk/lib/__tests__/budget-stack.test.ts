import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { BudgetStack } from '../budget-stack';

const alertEmail = 'alerts@example.invalid';

const app = new App();
const stack = new BudgetStack(app, 'TestBudgetStack', {
  env: { region: 'eu-central-1' },
  alertEmail,
});

const template = Template.fromStack(stack);
const { Resources } = template.toJSON();

const budgetId = template.getResourceId('AWS::Budgets::Budget');
const properties = Resources[budgetId].Properties;

describe('BudgetStack', () => {
  it('sets a monthly cost budget of 5 USD including credits', () => {
    expect(properties.Budget).toMatchObject({
      BudgetType: 'COST',
      TimeUnit: 'MONTHLY',
      BudgetLimit: { Amount: 5, Unit: 'USD' },
      CostTypes: { IncludeCredit: true },
    });
  });

  it('sends email alerts at the expected cost thresholds', () => {
    const notifications = properties.NotificationsWithSubscribers;

    expect(notifications).toHaveLength(3);

    for (const threshold of [0.1, 4, 5]) {
      expect(notifications).toContainEqual({
        Notification: {
          ComparisonOperator: 'GREATER_THAN',
          NotificationType: 'ACTUAL',
          Threshold: threshold,
          ThresholdType: 'ABSOLUTE_VALUE',
        },
        Subscribers: [{ SubscriptionType: 'EMAIL', Address: alertEmail }],
      });
    }
  });
});
