import express from "express";
import bcrypt from "bcryptjs";
import jwt from 'jsonwebtoken';
import cookieParser from "cookie-parser";
const router = express.Router();

router.use(cookieParser());

const saltRounds = 10;
let passwordHash = "";
let profileName = "";

function validateRegistrationInput(creds){
    if (!creds.email || !creds.username || !creds.password){
        return false;
    }

    return true;
}

function validateLoginInput(creds){
    if (!creds.username || !creds.password){
        return false;
    }

    return true;
}

// Registration Route -- (username, email, password)
router.post("/register", async (req, res, next) => {
    const creds = req.body;
    // validate input
    const isValid = validateRegistrationInput(creds);
    if (!isValid){
        return res.status(401).json({
            message: "Missing Credentials"
        });
    }

    // hash password
    const password = creds.password;
    // const passwordHash = await bcrypt.hash(password, 12); // 12 -- cost/work factor

    bcrypt.genSalt(saltRounds, (err, salt) => {
        bcrypt.hash(password, salt, async (err, hash) => {
            // Insert into database
            console.log(creds);
            console.log(hash);

            passwordHash = hash;
            profileName = creds.username;
        })
    });
    

    res.status(201).json({
        message: "Account Registered",
        username: creds.username,
        email: creds.email
    });
});

// Login Route -- (username, password)
router.post("/login", async (req, res, next) => {
    const creds = req.body;
    
    //Validate input
    const isValid = validateLoginInput(creds);
    if (!isValid){
        return res.status(401).json({
            message: "Missing Credentials"
        });
    }

    //Find User
    if (creds.username !== profileName) {
        res.send("Wrong Username");
        return;
    }

    await bcrypt.compare(creds.password, passwordHash, (err, result) => {
        if (!result) {
            return res.status(401).json({
                message: "Incorrect Password"
            });
        }
    
        const token = jwt.sign({username: creds.username}, "secret string");
        res.cookie("token", token);

        res.status(200).json({
            message: "JWT data sent",
            username: creds.username
        });
    }); // bool val

});

router.get("/verify", (req, res) => {
    const data = jwt.verify(req.cookies.token, "secret string");

    console.log("JWT data: ");
    console.log(data);

    res.status(200).json({
        message: "JWT data printed",
    });
});


export default router;