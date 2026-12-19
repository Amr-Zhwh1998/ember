// Static reference data: cities (for distance), categories + interests, prompts.
export const CITIES = [
  ['London', 'United Kingdom', 51.5074, -0.1278], ['Manchester', 'United Kingdom', 53.4808, -2.2426],
  ['Paris', 'France', 48.8566, 2.3522], ['Lyon', 'France', 45.764, 4.8357],
  ['Berlin', 'Germany', 52.52, 13.405], ['Munich', 'Germany', 48.1351, 11.582],
  ['Madrid', 'Spain', 40.4168, -3.7038], ['Barcelona', 'Spain', 41.3851, 2.1734],
  ['Lisbon', 'Portugal', 38.7223, -9.1393], ['Rome', 'Italy', 41.9028, 12.4964],
  ['Milan', 'Italy', 45.4642, 9.19], ['Amsterdam', 'Netherlands', 52.3676, 4.9041],
  ['Stockholm', 'Sweden', 59.3293, 18.0686], ['Copenhagen', 'Denmark', 55.6761, 12.5683],
  ['Vienna', 'Austria', 48.2082, 16.3738], ['Zurich', 'Switzerland', 47.3769, 8.5417],
  ['Dublin', 'Ireland', 53.3498, -6.2603], ['Warsaw', 'Poland', 52.2297, 21.0122],
  ['Istanbul', 'Türkiye', 41.0082, 28.9784], ['Athens', 'Greece', 37.9838, 23.7275],
  ['Cairo', 'Egypt', 30.0444, 31.2357], ['Dubai', 'UAE', 25.2048, 55.2708],
  ['Riyadh', 'Saudi Arabia', 24.7136, 46.6753], ['Tel Aviv', 'Israel', 32.0853, 34.7818],
  ['Lagos', 'Nigeria', 6.5244, 3.3792], ['Nairobi', 'Kenya', -1.2921, 36.8219],
  ['Cape Town', 'South Africa', -33.9249, 18.4241], ['Mumbai', 'India', 19.076, 72.8777],
  ['Delhi', 'India', 28.6139, 77.209], ['Bangkok', 'Thailand', 13.7563, 100.5018],
  ['Singapore', 'Singapore', 1.3521, 103.8198], ['Hong Kong', 'China', 22.3193, 114.1694],
  ['Shanghai', 'China', 31.2304, 121.4737], ['Seoul', 'South Korea', 37.5665, 126.978],
  ['Tokyo', 'Japan', 35.6762, 139.6503], ['Sydney', 'Australia', -33.8688, 151.2093],
  ['Melbourne', 'Australia', -37.8136, 144.9631], ['Auckland', 'New Zealand', -36.8509, 174.7645],
  ['New York', 'USA', 40.7128, -74.006], ['Los Angeles', 'USA', 34.0522, -118.2437],
  ['San Francisco', 'USA', 37.7749, -122.4194], ['Chicago', 'USA', 41.8781, -87.6298],
  ['Miami', 'USA', 25.7617, -80.1918], ['Austin', 'USA', 30.2672, -97.7431],
  ['Toronto', 'Canada', 43.6532, -79.3832], ['Vancouver', 'Canada', 49.2827, -123.1207],
  ['Mexico City', 'Mexico', 19.4326, -99.1332], ['São Paulo', 'Brazil', -23.5505, -46.6333],
  ['Buenos Aires', 'Argentina', -34.6037, -58.3816], ['Bogotá', 'Colombia', 4.711, -74.0721],
].map(([name, country, lat, lng]) => ({ name, country, lat, lng, label: `${name}, ${country}` }));

// slug, name, emoji, hue, description, [interest, emoji]...
export const CATEGORIES = [
  ['outdoors', 'Outdoors & Adventure', '🏔️', 150, 'Trails, summits and sunrise starts', [['Hiking', '🥾'], ['Camping', '⛺'], ['Climbing', '🧗'], ['Surfing', '🏄'], ['Cycling', '🚴'], ['Running', '🏃']]],
  ['foodie', 'Food & Drink', '🍜', 28, 'Supper clubs, street food and slow brunches', [['Cooking', '🍳'], ['Coffee', '☕'], ['Wine', '🍷'], ['Street food', '🌮'], ['Baking', '🥐'], ['Vegan', '🌱']]],
  ['creative', 'Art & Creativity', '🎨', 330, 'Makers, painters, designers and dreamers', [['Painting', '🖌️'], ['Photography', '📷'], ['Design', '✏️'], ['Writing', '📝'], ['Pottery', '🏺'], ['Fashion', '👗']]],
  ['music', 'Music & Nightlife', '🎧', 265, 'Live gigs, DJ sets and vinyl digging', [['Live music', '🎸'], ['Techno', '🪩'], ['Jazz', '🎷'], ['Piano', '🎹'], ['Karaoke', '🎤'], ['Festivals', '🎪']]],
  ['fitness', 'Fitness & Wellness', '🧘', 190, 'Strong body, calm mind', [['Yoga', '🧘'], ['Gym', '🏋️'], ['Pilates', '🤸'], ['Meditation', '🕯️'], ['Swimming', '🏊'], ['Boxing', '🥊']]],
  ['travel', 'Travel & Culture', '✈️', 215, 'Passport stamps and local secrets', [['Travel', '🧳'], ['Languages', '🗣️'], ['Museums', '🏛️'], ['Road trips', '🚐'], ['History', '📜'], ['Architecture', '🏙️']]],
  ['geek', 'Tech & Gaming', '🎮', 245, 'Pixels, code and board game nights', [['Gaming', '🕹️'], ['Board games', '🎲'], ['Coding', '💻'], ['Sci-fi', '🚀'], ['Anime', '🍥'], ['Startups', '💡']]],
  ['home', 'Cozy & Homebody', '🛋️', 45, 'Movie marathons and plant parents', [['Movies', '🎬'], ['Reading', '📚'], ['Gardening', '🪴'], ['Series', '📺'], ['Podcasts', '🎙️'], ['Crafts', '🧶']]],
  ['animals', 'Pets & Animals', '🐕', 20, 'Dog people, cat people, all people', [['Dogs', '🐶'], ['Cats', '🐱'], ['Horses', '🐴'], ['Birdwatching', '🐦'], ['Volunteering', '🤝']]],
  ['lifestyle', 'Lifestyle & Values', '🌿', 100, 'What matters to you', [['Sustainability', '♻️'], ['Spirituality', '✨'], ['Entrepreneurship', '📈'], ['Fashion', '👗'], ['Self-growth', '🌱']]],
];

export const GOALS = {
  relationship: 'A long-term relationship',
  casual: 'Something casual',
  friends: 'New friends',
  open: 'Open to see what happens',
};

export const PROMPTS = [
  'The way to my heart is…',
  'A perfect Sunday looks like…',
  'I geek out on…',
  'Two truths and a lie…',
  'My most controversial opinion…',
  'Together we could…',
  'I\'m looking for someone who…',
];

export const REPORT_REASONS = ['Fake profile or spam', 'Inappropriate photos', 'Harassment or hate', 'Underage user', 'Scam or money request', 'Other'];
