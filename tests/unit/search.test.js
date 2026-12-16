
import { describe, expect, it } from 'vitest';
import { createMatcher, matches, voiceSearchLanguage } from '../../public/js/search.js';

describe('shared grocery search', () => {
  const milk = {name:'Milk', keywords:'fresh', description:'Full cream 500 ml'};
  it.each(['Milk','mil','mlk','mlik','miilk','doodh','दूध','FRESH MILK','full-cream','500 ml','dairy','dairy doodh'])('finds %s', query => {
    expect(matches(milk,query,'Dairy')).toBe(true);
  });
  it.each(['rice','sugar','milk rice','xyz','foil'])('rejects unrelated %s', query => {
    expect(matches(milk,query,'Dairy')).toBe(false);
  });
  it('matches aliases in either language without expanding unrelated words or categories', () => {
    expect(matches({name:'दूध'},'milk')).toBe(true);
    expect(matches({name:'Basmati Rice'},'चावल')).toBe(true);
    expect(matches({name:'Foil'},'तेल')).toBe(false);
    expect(matches({name:'Chickpea'},'चावल','Flour & Rice')).toBe(false);
    expect(matches({name:'Chickpea'},'flour & rice','Flour & Rice')).toBe(true);
  });
  it('supports reusable queries, empty searches and category names', () => {
    const matcher = createMatcher('doodh fresh');
    expect(matcher(milk)).toBe(true);
    expect(matcher({name:'Milk'})).toBe(false);
    expect(matches({name:'Dairy'},'diary')).toBe(true);
    expect(matches(milk,'  ')).toBe(true);
  });
  it('uses the same voice locale selection for both interfaces', () => {
    expect(voiceSearchLanguage('hi-IN')).toBe('hi-IN');
    expect(voiceSearchLanguage('en-IN')).toBe('en-IN');
  });
});
