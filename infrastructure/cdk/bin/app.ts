import { App, CliCredentialsStackSynthesizer } from 'aws-cdk-lib';
import { BackendStack } from '../lib/backend-stack';
import { BudgetStack } from '../lib/budget-stack';
import { DataStack } from '../lib/data-stack';

const awsRegion = process.env.AWS_REGION?.trim();
if (!awsRegion) {
  throw new Error('Set AWS_REGION before synthesizing the StoryVerse stacks.');
}

// The alert email is written into the generated CloudFormation template.
const budgetAlertEmail = process.env.BUDGET_ALERT_EMAIL?.trim();
if (!budgetAlertEmail) {
  throw new Error(
    'Set BUDGET_ALERT_EMAIL before synthesizing the budget stack.',
  );
}

const app = new App();
new BudgetStack(app, 'storyverse-budget', {
  env: { region: awsRegion },
  synthesizer: new CliCredentialsStackSynthesizer(), // skip CDK bootstrap process ; not needed for simple Budget setup
  alertEmail: budgetAlertEmail,
});

const dataStack = new DataStack(app, 'storyverse-data', {
  env: { region: awsRegion },
});

new BackendStack(app, 'storyverse-backend', {
  env: { region: awsRegion },
  storiesTable: dataStack.storiesTable,
});
