import { Hash } from 'lucide-react';
import type { Topic } from '../types/scholar';

interface TopicsListProps {
  topics: Topic[];
  compact?: boolean;
}

export function TopicsList({ topics = [], compact = false }: TopicsListProps) {
  if (!topics || topics.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1">
      {topics.map((topic, index) => {
        // Extract the topic name, handling cases where it might be an object
        let topicName = '';

        if (typeof topic.name === 'object' && topic.name !== null) {
          // If name is an object, use the title property if available
          topicName = (topic.name as { title?: string }).title || 'Unknown Topic';
        } else {
          // Otherwise use the name directly if it's a primitive value
          topicName = String(topic.name || 'Unknown Topic');
        }

        return (
          <a
            key={index}
            href={topic.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center space-x-1 px-2 py-0.5 min-h-[40px] sm:min-h-0 bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 text-[#1f5c5c] dark:text-[#5bbdbd] rounded-full transition-colors ${
              compact ? 'text-[11px] sm:text-[10px]' : 'text-xs'
            }`}
            title={topicName}
          >
            <Hash className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} aria-hidden="true" />
            <span>{topicName}</span>
          </a>
        );
      })}
    </div>
  );
}