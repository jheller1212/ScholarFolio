import { describe, expect, it } from 'vitest';
import { toWinAnsi } from '../pdfText';

describe('toWinAnsi', () => {
  it('keeps WinAnsi text untouched', () => {
    expect(toWinAnsi('Müller & Søren — “quotes” … €5 · café')).toEqual({
      text: 'Müller & Søren — “quotes” … €5 · café',
      replaced: false,
    });
  });

  it('simplifies letters the core fonts lack and reports it', () => {
    // Š is in WinAnsi and stays; ł, č and ć are not.
    expect(toWinAnsi('Łukasz Ščepanović')).toEqual({ text: 'Lukasz Šcepanovic', replaced: true });
    expect(toWinAnsi('Đặng Thị')).toEqual({ text: 'Dang Thi', replaced: true });
    expect(toWinAnsi('İstanbul ı')).toEqual({ text: 'Istanbul i', replaced: true });
  });

  it('replaces non-Latin scripts with "?" rather than emitting garbage', () => {
    expect(toWinAnsi('李 伟 (Li Wei)')).toEqual({ text: '? ? (Li Wei)', replaced: true });
    expect(toWinAnsi('Иванов')).toEqual({ text: '??????', replaced: true });
  });

  it('handles empty input', () => {
    expect(toWinAnsi('')).toEqual({ text: '', replaced: false });
  });
});
