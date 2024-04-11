const admin = require("firebase-admin");

/**
 * Middleware to create authenticated routes using Firebase Auth
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @return {null}
 */
function authenticate(req, res, next) {
  const header = req.headers.authorization;

  // ensure headers are associated with request
  if (!header || !header.startsWith("Bearer ")) {
    res.statusMessage = "Unauthorized Header. Access Denied";
    return res.status(401).send("Unauthorized Header. Access Denied");
  }

  // get token from request
  const token = header.substring(7, header.length);

  if (!token) {
    res.statusMessage = "Unauthorized Header. Access Denied";
    return res.status(401).send("Unauthorized Header. Access Denied");
  }

  admin.auth().verifyIdToken(token)
      .then((decodedToken) => {
        // if (!decodedToken.email_verified) {
        //     return res.status(401).send('Your email needs to be verified.')
        // }

        // attach uid to body for the route to use
        req.headers.userId = decodedToken.uid;
        req.headers.timeLoggedIn = decodedToken.auth_time;
        next();
      })
      .catch((error) => {
        console.log(error);
        res.status(401).send("Unauthorized Header. Access Denied");
      });

  // end function
}

module.exports = authenticate;
