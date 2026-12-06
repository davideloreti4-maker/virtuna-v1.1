/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { FieldWait, FieldWaitContext, type FieldWaitProps } from '../field-wait';

const stages = [
  { name: 'Resolving', status: 'done' as const },
  { name: 'Decoding', status: 'active' as const },
];

describe('an in-thread field\'s wait (loading audit 2026-12-05, L7)', () => {
  it('unset (the legacy look): the spine, every planned step drawn', () => {
    const { container } = render(<FieldWait skill="remix" stages={stages} plan={['Resolving', 'Decoding', 'Adapting']} />);
    expect(container).toHaveTextContent('Resolving');
    expect(container).toHaveTextContent('Decoding');
    expect(container).toHaveTextContent('Adapting');
  });

  it('set (the new look\'s thread): drawn by what the thread hands it, with the run, stages, plan and evidence', () => {
    const seen: FieldWaitProps[] = [];
    const draw = (props: FieldWaitProps) => {
      seen.push(props);
      return <p data-testid="next-wait">{props.skill}</p>;
    };
    const { getByTestId, container } = render(
      <FieldWaitContext.Provider value={draw}>
        <FieldWait skill="remix" stages={stages} plan={['Resolving']} evidence={null} />
      </FieldWaitContext.Provider>,
    );
    expect(getByTestId('next-wait')).toHaveTextContent('remix');
    expect(container).not.toHaveTextContent('Decoding');
    expect(seen.at(-1)).toEqual({ skill: 'remix', stages, plan: ['Resolving'], evidence: null });
  });
});
