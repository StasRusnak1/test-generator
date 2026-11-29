/**
 * Єдина назва тесту в інтерфейсі: поле «тема», з fallback на legacy `title`.
 */
export function testDisplayTopic(test: {
  title?: string;
  topic?: string;
} | null | undefined): string {
  const topic = test?.topic?.trim();
  if (topic) {
    return topic;
  }
  return test?.title?.trim() ?? "";
}

/** Однакові `title` і `topic` для API: пріоритет у значенні теми. */
export function unifiedTestNameFromFields(fields: {
  title: string;
  topic: string;
}): { title: string; topic: string } {
  const name = fields.topic.trim() || fields.title.trim();
  return { title: name, topic: name };
}
