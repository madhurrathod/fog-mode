// SNS notifications. Not used locally and not yet run against AWS.
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

export function createSnsNotifier(TopicArn) {
  const sns = new SNSClient({});
  return {
    async send(trip, alert) {
      await sns.send(new PublishCommand({ TopicArn, Subject: 'Fog Mode alert', Message: alert.text }));
    },
  };
}
