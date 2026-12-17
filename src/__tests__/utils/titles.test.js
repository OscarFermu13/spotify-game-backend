const { cleanTitle, normalize, significantWords } = require('../../utils/titles');

describe('cleanTitle', () => {
    it.each([
        ['Bohemian Rhapsody - Remastered 2011', 'Bohemian Rhapsody'],
        ['Despacito (feat. Daddy Yankee)', 'Despacito'],
        ['Hotel California - Live', 'Hotel California'],
        ['Licencia para matar', 'Licencia para matar'],
        ['La Bachata - En Vivo', 'La Bachata'],
        ['Mr. Brightside', 'Mr. Brightside'],
    ])('%s → %s', (input, expected) => {
        expect(cleanTitle(input)).toBe(expected);
    });
});

describe('normalize / significantWords', () => {
    it('quita tildes, signos y mayúsculas', () => {
        expect(normalize('¡Corazón Partío!')).toBe('corazon partio');
    });

    it('ignora palabras cortas', () => {
        expect(significantWords('Licencia para matar')).toEqual(['licencia', 'matar']);
        expect(significantWords('Living with your ghost')).toEqual(['living', 'ghost']);
        expect(significantWords('La vie en rose')).toEqual(['rose']);
    });
});
