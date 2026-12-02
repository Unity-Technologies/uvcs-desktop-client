import type { ReactNode } from 'react';
import { Button } from '../Button';
import { Dialog } from './Dialog';
import { askDialog } from './dialogStore';

export interface Choice<T> {
  value: T;
  label: string;
}

export interface ChooseOptions<T> {
  title: string;
  message?: ReactNode;
  /** The first is the default, taken with Enter and shown last, next to the others. */
  choices: [Choice<T>, ...Choice<T>[]];
  /** Whether the default choice destroys something. */
  danger?: boolean;
}

/** Asks a question that has more than one answer besides Cancel; undefined when cancelled. */
export async function choose<T>({ title, message, choices, danger }: ChooseOptions<T>): Promise<T | undefined> {
  const [byDefault, ...others] = choices;
  return askDialog<T>((finish) => (
    <Dialog
      title={title}
      description={message}
      onClose={() => finish(undefined)}
      onSubmit={() => finish(byDefault.value)}
      footer={
        <>
          <Button onClick={() => finish(undefined)}>Cancel</Button>
          {others.map((choice) => (
            <Button key={choice.label} onClick={() => finish(choice.value)}>
              {choice.label}
            </Button>
          ))}
          <Button type="submit" variant={danger ? 'danger' : 'primary'} autoFocus>
            {byDefault.label}
          </Button>
        </>
      }
    />
  ));
}
