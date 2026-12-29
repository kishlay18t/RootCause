import cookieParser from 'cookie-parser';
import express from 'express';

const app = express();
const port = 3000;
app.use(cookieParser());

app.get("/", (req, res) => {
    res.cookie("Name", "Kishlay");

    res.send({
        message: "Done setting up the cookie." 
    });
});

app.get("/read", (req, res) => {
    console.log(req.cookies);

    res.send({
        message: "Go read the current cookie." 
    });
});


app.listen(port, () => {
    console.log(`The server is listening on port: ${port}`);
});