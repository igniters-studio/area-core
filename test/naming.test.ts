import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkEventName, checkPropertyName, checkValue } from '../src/naming.ts';

const rules = (issues: { rule: string }[]) => issues.map((i) => i.rule);

test('an AREA-shaped event name complies', () => {
  assert.deepEqual(checkEventName('core_action_completed'), []);
  assert.deepEqual(checkEventName('paywall_shown'), []);
});

test('an event name breaks the pattern, the length, the grammar or a reserved name', () => {
  assert.deepEqual(rules(checkEventName('ShareTapped')), ['pattern', 'object_verb']);
  assert.deepEqual(rules(checkEventName('streak_lost')), ['object_verb']);
  assert.deepEqual(rules(checkEventName('completed')), ['object_verb']);
  assert.deepEqual(rules(checkEventName('screen_view')), ['reserved_name', 'object_verb']);
  assert.deepEqual(rules(checkEventName('firebase_link_opened')), ['reserved_prefix']);
  assert.deepEqual(rules(checkEventName(`${'a'.repeat(35)}_opened`)), ['max_length']);
});

test('property names: pattern, length by scope, reserved names, boolean prefix', () => {
  assert.deepEqual(checkPropertyName('is_premium', 'event', 'boolean'), []);
  assert.deepEqual(rules(checkPropertyName('premium', 'event', 'boolean')), ['boolean_prefix']);
  assert.deepEqual(rules(checkPropertyName('user_id')), ['reserved_name']);
  assert.deepEqual(rules(checkPropertyName('_internal')), ['pattern', 'reserved_prefix']);
  assert.deepEqual(rules(checkPropertyName('a_rather_long_user_property', 'user')), ['max_length']);
  assert.deepEqual(checkPropertyName('a_rather_long_user_property', 'event'), []);
});

test('a value longer than the limit', () => {
  assert.deepEqual(checkValue('short'), []);
  assert.deepEqual(rules(checkValue('x'.repeat(101))), ['max_value_length']);
});
