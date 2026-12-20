// Email through SNS, with one topic per journey and address so nobody can receive another passenger's messages.
// SNS sends nothing to an address until its owner confirms. Deleting the topic ends the sharing.
import { SNSClient, CreateTopicCommand, SubscribeCommand, PublishCommand, DeleteTopicCommand } from '@aws-sdk/client-sns';

export function createSnsMailer() {
  const sns = new SNSClient({});
  return {
    async invite(tripId, email, tag) {
      const { TopicArn } = await sns.send(new CreateTopicCommand({ Name: `fog-mode-family-${tripId}-${tag}`, Attributes: { DisplayName: 'Fog Mode' } }));
      await sns.send(new SubscribeCommand({ TopicArn, Protocol: 'email', Endpoint: email }));
      return TopicArn;
    },
    async send(TopicArn, text) {
      await sns.send(new PublishCommand({ TopicArn, Subject: 'Fog Mode: journey update', Message: text }));
    },
    async close(TopicArn) { await sns.send(new DeleteTopicCommand({ TopicArn })); },
  };
}
