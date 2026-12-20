import { fireEvent,render,screen,waitFor } from '@testing-library/react';
import { expect,it,vi } from 'vitest';
import { Button } from '../components/ui/button';
import { guardWriteClient } from './guarded-action';
it('five clicks disable the write button and send one request',async()=>{
  let complete!:()=>void;
  const write=vi.fn(()=>new Promise<void>(r=>{complete=r;}));
  const client=guardWriteClient({createUser:write},'fixture');
  render(<Button onClick={()=>{void client.createUser();}}>Save fixture</Button>);
  const button=screen.getByRole('button',{name:'Save fixture'});
  for(let i=0;i<5;i++)fireEvent.click(button);
  await waitFor(()=>expect(write).toHaveBeenCalledTimes(1));
  expect(button).toBeDisabled();expect(button).toHaveAttribute('aria-busy','true');
  complete();await waitFor(()=>expect(button).not.toBeDisabled());
});
