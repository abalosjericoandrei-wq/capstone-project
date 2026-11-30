'use client';

import Image from 'next/image';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

function imageSource(messageId: string, index: number) {
  const params = new URLSearchParams({ message: messageId, image: String(index) });
  return '/api/support-chat/messenger-image?' + params;
}

export function ChatMessageImages({ messageId, count }: { messageId: string; count: number }) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <div className={count > 1 ? 'grid max-w-sm grid-cols-2 gap-1.5' : 'max-w-64'}>
      {Array.from({ length: count }, (_, index) => (
        <Button key={index} type="button" variant={null} size={null}
          className="block w-full overflow-hidden rounded-lg bg-muted p-0"
          aria-label={count > 1 ? 'Enlarge photo ' + (index + 1) : 'Enlarge photo'}
          onClick={() => setSelected(index)}>
          <Image src={imageSource(messageId, index)} alt="Messenger photo" width={320} height={240}
            unoptimized referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
        </Button>
      ))}
      {selected !== null && (
        <Modal open title="Messenger photo" size="wide" onClose={() => setSelected(null)}>
          <Image src={imageSource(messageId, selected)} alt="Enlarged Messenger photo" width={1200} height={900}
            unoptimized loading="eager" referrerPolicy="no-referrer" className="mx-auto max-h-[65dvh] w-full object-contain" />
        </Modal>
      )}
    </div>
  );
}
