import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runPushWake,wakePush} from '../src/lib/notifications.ts';
test('push wake retries a transient drain failure once',async()=>{
 let attempts=0;const expected={processed:1,configured:true};
 const result=await runPushWake({},async()=>{if(++attempts===1)throw Error('synthetic temporary failure');return expected;});
 assert.equal(attempts,2);assert.deepEqual(result,expected);
});
test('push wake leaves a failed job for scheduled recovery after bounded retry',async()=>{
 let attempts=0;assert.equal(await runPushWake({},async()=>{attempts++;throw Error('synthetic persistent failure')}),undefined);assert.equal(attempts,2);
});
test('push wake does not retry a successful or empty drain, or schedule without config',async()=>{
 let attempts=0;assert.deepEqual(await runPushWake({},async()=>{attempts++;return {processed:0,configured:true}}),{processed:0,configured:true});assert.equal(attempts,1);
 wakePush({env:{},executionCtx:{waitUntil(){assert.fail('unexpected push job')}}});
});
