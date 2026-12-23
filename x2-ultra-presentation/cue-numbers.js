// The suffixes let us insert live experiments without renumbering shared links.
function x2CueNumber(slide, index) {
    if (Number(slide) === 3) return [1,2,3,4,5,'5b',6,7,8,'8a','8b','8c','8d',9,10,11][index];
    if (Number(slide) === 4) return [1,2,3,4,5,6,'6a','6b','6c','6d',7,8][index];
    if (Number(slide) === 9 && index >= 5) return index === 5 ? '5a' : index;
    return index + 1;
}
