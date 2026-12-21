package {
    // Each character lays down one island. A letter, checkpoint and finish
    // are part of every itinerary. Routes can be edited in Classes & interfaces.
    public class Routes {
        public static const worlds:Array = [
            "Peachrise Orchard","Mistbell Falls","Honeycomb Heights",
            "Aurora Gardens","Moonbloom Palace"
        ];
        public static const guards:Array = [
            "Briar Bull","Mist Moth","Honey Horn","Aurora Wisp","King Nightshade"
        ];
        public static const names:Array = [
            "First Delivery","Bramble Lane","Postmark Hill","Windmill Walk","Thorn Gate",
            "Cloud Ferry","Dewdrop Run","Bellflower Lift","Icebox Brook","Waterwheel",
            "Suncomb Rise","Pepper Patch","Melting Steps","Queen's Flight","Amber Vault",
            "Snowpetal Pass","Lantern Lake","Stargazer","Night Express","Violet Tower",
            "Drawbridge","Royal Mail","Ghost Carousel","Crown Courtyard","The Last Letter"
        ];
        // u / d change elevation, a and g are short and long crossings.
        // e b s t h are walkers, bees, skaters, thorns and seed cannons.
        // p springs, m ferries, v lifts, c crumbles, i ice, r brambles.
        // w f * give wings, fire and starlight. x is a breakable cache.
        // l marks a secret, k a key, | a mailbox and @ a boss arena.
        public static const paths:Array = [
            "aeuld|aeuaed",       "eauelx|rdaesp",     "upblads|ergxdu",
            "bapugsl|uwgbder",    "exubdl|fa@",
            "ambuelv|eamdgb",     "sbiglxe|ivberud",   "vupbwlm|vrakbmd",
            "gihaldv|ie*irbkm",   "wmvdblr|fa@",
            "uecrpulm|bcgsdux",   "hfbsugc|elrhmkv",   "ucvblpc|gxcsmrkb",
            "bmbwtlg|vb*bcprku",  "hescmbl|fw@",
            "iitvgel|hiusbick",   "vbwhdsk|mpgrlveu",  "gtplvbh|c*rahimks",
            "mwgbcbil|rsxhvdkc",  "tbvhrli|fsa@",
            "mhcgrkv|suclpbht",   "fbhsicl|mgrtuvkb",  "vcbtkmi|whslgcpvr",
            "htsibclv|rkg*htmcb", "spbvmthcl|fwa@"
        ];
        public static const messages:Array = [
            "My favorite place is next to you.",
            "A thousand flowers and I still pick you.",
            "I would climb every hill with you.",
            "Even the wind knows your name.",
            "My heart has your address.",
            "Above the clouds or under one umbrella.",
            "I love the sound of your laugh.",
            "You lift me up on the hardest days.",
            "You make the cold mornings warm.",
            "I would find you in any world.",
            "Every sunrise is better with you.",
            "I love our little adventures.",
            "Take my hand. We can go slowly.",
            "Home is wherever we land.",
            "Thank you for choosing me.",
            "You are the good part of every day.",
            "I love the quiet minutes with you.",
            "I still get butterflies.",
            "One more dance under the stars?",
            "You are my favorite hello.",
            "I would cross this bridge a million times.",
            "Of all the letters I could send...",
            "There are three words I never tire of.",
            "I love you.",
            "I would marry you all over again."
        ];
        // Paper passwords work in file URLs and sandboxed Test Movie alike.
        public static const stamps:Array = [
            "1431","8192","4265","6257","2840","7581","2064","4180","6403","3154",
            "8225","9496","3178","4231","8056","1264","5742","3630","9481","4647",
            "1394","5848","7251","8160","2514"
        ];
    }
}
