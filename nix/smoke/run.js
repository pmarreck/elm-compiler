// Runs a compiled Main.elm: sends the number given on the command line to the
// `request` port and prints what the program answers on `result`.
const path = require("path");

const [file, input] = process.argv.slice(2);
const { Elm } = require(path.resolve(file));
const app = Elm.Main.init();

app.ports.result.subscribe((answer) => {
  console.log(answer);
});
app.ports.request.send(Number(input));
