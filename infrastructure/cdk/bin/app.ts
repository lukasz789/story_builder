import { App, CliCredentialsStackSynthesizer } from 'aws-cdk-lib';
import { AuthStack } from '../lib/auth-stack';
import { BackendStack } from '../lib/backend-stack';
import { BudgetStack } from '../lib/budget-stack';
import { DataStack } from '../lib/data-stack';

// CDK can embed configuration values in generated CloudFormation templates.
// Sensitive credentials should be stored in a service such as AWS Secrets Manager.
const awsRegion = process.env.AWS_REGION?.trim();
const budgetAlertEmail = process.env.BUDGET_ALERT_EMAIL?.trim();
const cognitoDomainPrefix = process.env.COGNITO_DOMAIN_PREFIX?.trim();
const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
const frontendUrl = process.env.FRONTEND_URL?.trim();

const domainPrefixPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

if (!awsRegion) {
  throw new Error('Set AWS_REGION before synthesizing the StoryVerse stacks.');
}

if (!budgetAlertEmail) {
  throw new Error(
    'Set BUDGET_ALERT_EMAIL before synthesizing the budget stack.',
  );
}

if (!cognitoDomainPrefix || !domainPrefixPattern.test(cognitoDomainPrefix)) {
  throw new Error(
    'Set COGNITO_DOMAIN_PREFIX to 1-63 lowercase letters, digits or hyphens, without leading or trailing hyphens.',
  );
}

if (!googleClientId) {
  throw new Error('Set GOOGLE_CLIENT_ID before synthesizing the auth stack.');
}

// Cognito callback and logout paths will be appended to this origin.
if (
  !frontendUrl ||
  !frontendUrl.startsWith('https://') ||
  frontendUrl.includes('*') ||
  URL.parse(frontendUrl)?.origin !== frontendUrl
) {
  throw new Error(
    'Set FRONTEND_URL to an exact HTTPS origin without a trailing slash.',
  );
}

const app = new App();
new BudgetStack(app, 'storyverse-budget', {
  env: { region: awsRegion },
  synthesizer: new CliCredentialsStackSynthesizer(), // skip CDK bootstrap process ; not needed for simple Budget setup
  alertEmail: budgetAlertEmail,
});

const authStack = new AuthStack(app, 'storyverse-auth', {
  env: { region: awsRegion },
  domainPrefix: cognitoDomainPrefix,
  googleClientId,
  frontendUrl,
});

const dataStack = new DataStack(app, 'storyverse-data', {
  env: { region: awsRegion },
});

new BackendStack(app, 'storyverse-backend', {
  env: { region: awsRegion },
  storiesTable: dataStack.storiesTable,
  cognitoIssuer: authStack.cognitoIssuer,
  cognitoClientId: authStack.cognitoClientId,
});
