import NexNoteLive from '@/components/live/NexNoteLive';
import './live.css';

export const dynamic = 'force-static';

/** The entry of the iPad app Nex Note Live. It loads nothing of the editor. */
export default function LivePage() {
  return <NexNoteLive />;
}
